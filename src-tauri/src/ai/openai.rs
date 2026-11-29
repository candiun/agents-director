use super::{
    MAX_RESPONSE, Provider, ProviderInput,
    providers::{config, discovery_config, validate_endpoint},
    validate_generated,
};
use futures_util::future::{Either, select};
use std::time::Duration;
use tauri::AppHandle;
use tokio::sync::watch;

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(180))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Unable to initialize the provider connection.".into())
}

fn request(
    client: &reqwest::Client,
    provider: &Provider,
    secret: Option<&str>,
    path: &str,
) -> Result<reqwest::RequestBuilder, String> {
    let endpoint = validate_endpoint(&provider.endpoint)?
        .join(path)
        .map_err(|_| "Invalid endpoint.".to_string())?;

    let req = if path == "models" {
        client.get(endpoint)
    } else {
        client.post(endpoint)
    };

    Ok(if let Some(secret) = secret {
        req.bearer_auth(secret)
    } else {
        req
    })
}

pub async fn models(root: std::path::PathBuf, input: ProviderInput) -> Result<Vec<String>, String> {
    let (provider, secret) =
        tauri::async_runtime::spawn_blocking(move || discovery_config(&root, input))
            .await
            .map_err(|_| "Credential lookup failed.")??;

    let mut response = request(&client()?, &provider, secret.as_deref(), "models")?
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| {
            format!(
                "Connection failed: {}",
                if e.is_timeout() {
                    "request timed out"
                } else {
                    "provider unavailable"
                }
            )
        })?
        .error_for_status()
        .map_err(|e| match e.status().map(|status| status.as_u16()) {
            Some(401) => "Authentication failed. Check the API key.".into(),
            Some(403) => "Access denied. Check the provider and API key permissions.".into(),
            Some(404) => "Model list not found. Check the provider endpoint.".into(),
            status => format!("Provider returned HTTP {}.", status.unwrap_or(0)),
        })?;

    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Could not read the model list.")?
    {
        if bytes.len() + chunk.len() > MAX_RESPONSE {
            return Err("The model list exceeds 2 MB.".into());
        }
        bytes.extend_from_slice(&chunk);
    }

    let data: serde_json::Value =
        serde_json::from_slice(&bytes).map_err(|_| "Invalid model list from provider.")?;
    let items = data
        .get("data")
        .and_then(|x| x.as_array())
        .ok_or("Invalid model list from provider.")?;

    Ok(items
        .iter()
        .filter_map(|item| item.get("id").and_then(|id| id.as_str()).map(str::to_owned))
        .take(1000)
        .collect())
}

pub(crate) async fn generate(
    app: AppHandle,
    root: std::path::PathBuf,
    id: i64,
    request_id: String,
    generation: super::Generation,
    frozen: Option<(Provider, Option<String>)>,
    mut cancel: watch::Receiver<bool>,
) {
    let reporter = super::stream::Reporter::new(app, request_id, !generation.validate_proposal);
    let result = generate_response(root, id, generation, frozen, &mut cancel, &reporter).await;
    reporter.finish(result);
}

async fn generate_response(
    root: std::path::PathBuf,
    id: i64,
    generation: super::Generation,
    frozen: Option<(Provider, Option<String>)>,
    cancel: &mut watch::Receiver<bool>,
    reporter: &super::stream::Reporter,
) -> Result<(), String> {
    if generation.prompt.len() + generation.instructions.len() > MAX_RESPONSE {
        return Err("Request is too large.".into());
    }

    let (provider, secret) = match frozen {
        Some(config) => config,
        None => tauri::async_runtime::spawn_blocking(move || config(&root, id))
            .await
            .map_err(|_| "Credential lookup failed.")??,
    };

    if provider.model.trim().is_empty() {
        return Err("Select a model in provider settings.".into());
    }

    let req = request(&client()?, &provider, secret.as_deref(), "chat/completions")?.json(
        &serde_json::json!({
            "model": provider.model,
            "temperature": provider.temperature,
            "stream": true,
            "messages": [
                {"role": "system", "content": generation.instructions},
                {"role": "user", "content": generation.prompt}
            ]
        }),
    );

    let response = match select(Box::pin(cancel.changed()), Box::pin(req.send())).await {
        Either::Left(_) => return Err("Cancelled".into()),
        Either::Right((result, _)) => result.map_err(|e| {
            if e.is_timeout() {
                "Request timed out."
            } else {
                "Provider connection failed."
            }
            .to_string()
        })?,
    };

    let mut response = response.error_for_status().map_err(|e| {
        format!(
            "Provider returned HTTP {}.",
            e.status().map(|s| s.as_u16()).unwrap_or(0)
        )
    })?;

    if response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.starts_with("application/json"))
    {
        let mut bytes = Vec::new();
        loop {
            let chunk = match select(Box::pin(cancel.changed()), Box::pin(response.chunk())).await {
                Either::Left(_) => return Err("Cancelled".into()),
                Either::Right((result, _)) => result.map_err(|_| "Provider response failed.")?,
            };
            let Some(chunk) = chunk else { break };
            if bytes.len() + chunk.len() > MAX_RESPONSE {
                return Err("Provider response exceeds 2 MB.".into());
            }
            bytes.extend_from_slice(&chunk);
        }

        let value: serde_json::Value =
            serde_json::from_slice(&bytes).map_err(|_| "Malformed provider response.")?;
        if !generation.validate_proposal
            && let Some(usage) = value.get("usage")
        {
            reporter.emit("usage", &serde_json::json!({"input":usage.get("prompt_tokens"),"output":usage.get("completion_tokens"),"total":usage.get("total_tokens")}).to_string());
        }
        let choice = value
            .pointer("/choices/0")
            .ok_or("Provider returned no response.")?;
        if choice.get("finish_reason").and_then(|v| v.as_str()) != Some("stop") {
            return Err("Provider returned an incomplete response.".into());
        }
        let generated = choice
            .pointer("/message/content")
            .and_then(|v| v.as_str())
            .ok_or("Provider returned no response text.")?;

        reporter.emit("chunk", generated);
        if generation.validate_proposal {
            validate_generated(generated)?;
        }
        return Ok(());
    }

    let generated = super::stream::consume(
        response,
        cancel,
        super::stream::Protocol::ChatCompletions,
        reporter,
    )
    .await?;

    if generation.validate_proposal {
        validate_generated(&generated)?;
    }
    Ok(())
}
