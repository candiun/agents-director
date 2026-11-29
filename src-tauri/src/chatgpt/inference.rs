use super::{credentials, session};
use futures_util::future::{Either, select};
use serde::Serialize;
use std::{path::PathBuf, time::Duration};
use tauri::AppHandle;
use tokio::sync::watch;

const MAX: usize = 2_000_000;
#[derive(Serialize)]
pub struct Model {
    pub slug: String,
    pub display_name: String,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(180))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Could not initialize the ChatGPT connection.".into())
}

fn status(error: reqwest::Error) -> String {
    match error.status().map(|s| s.as_u16()) {
        Some(401) => "ChatGPT session expired. Sign in again.".into(),
        Some(403) => "ChatGPT plan access is unavailable for this account.".into(),
        Some(429) => {
            "ChatGPT usage limit reached. Check ChatGPT settings for usage and limits.".into()
        }
        Some(code) => format!("ChatGPT returned HTTP {code}."),
        None => "ChatGPT connection failed.".into(),
    }
}

pub async fn models(root: PathBuf) -> Result<Vec<Model>, String> {
    let token = session::access(root).await?;
    let mut response = client()?
        .get("https://api.openai.com/v1/models")
        .timeout(Duration::from_secs(20))
        .bearer_auth(token)
        .send()
        .await
        .map_err(status)?
        .error_for_status()
        .map_err(status)?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Could not read ChatGPT models.")?
    {
        if bytes.len() + chunk.len() > MAX {
            return Err("ChatGPT model list is too large.".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    let data: serde_json::Value =
        serde_json::from_slice(&bytes).map_err(|_| "Invalid ChatGPT model list.")?;
    let models = data
        .get("models")
        .and_then(|v| v.as_array())
        .ok_or("Invalid ChatGPT model list.")?;
    Ok(models
        .iter()
        .filter(|m| m.get("visibility").and_then(|v| v.as_str()) == Some("list"))
        .filter_map(|m| {
            let slug = m.get("slug")?.as_str()?.to_owned();
            Some(Model {
                display_name: m
                    .get("display_name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&slug)
                    .to_owned(),
                slug,
            })
        })
        .take(1000)
        .collect())
}

pub(crate) async fn generate(
    app: AppHandle,
    root: PathBuf,
    request_id: String,
    generation: crate::ai::Generation,
    frozen_model: Option<String>,
    mut cancel: watch::Receiver<bool>,
) {
    let reporter = crate::ai::stream::Reporter::new(app, request_id, !generation.validate_proposal);
    let result = generate_response(root, generation, frozen_model, &mut cancel, &reporter).await;
    reporter.finish(result);
}

async fn generate_response(
    root: PathBuf,
    generation: crate::ai::Generation,
    frozen_model: Option<String>,
    cancel: &mut watch::Receiver<bool>,
    reporter: &crate::ai::stream::Reporter,
) -> Result<(), String> {
    if generation.prompt.len() + generation.instructions.len() > MAX {
        return Err("Request is too large.".into());
    }
    let model = match frozen_model {
        Some(model) => model,
        None => {
            tauri::async_runtime::spawn_blocking({
                let root = root.clone();
                move || credentials::account(&root)
            })
            .await
            .map_err(|_| "Could not read ChatGPT settings.")??
            .ok_or("Sign in with ChatGPT first.")?
            .model
        }
    };
    if model.trim().is_empty() {
        return Err("Select a ChatGPT model in provider settings.".into());
    }
    let refresh = tauri::async_runtime::spawn(session::access(root));
    let token = match select(Box::pin(cancel.changed()), Box::pin(refresh)).await {
        Either::Left(_) => return Err("Cancelled".into()),
        Either::Right((result, _)) => result.map_err(|_| "ChatGPT session refresh stopped.")??,
    };
    let request = client()?.post("https://api.openai.com/v1/responses").bearer_auth(token).json(&serde_json::json!({"model":model,"instructions":generation.instructions,"input":[{"role":"user","content":generation.prompt}],"store":false,"stream":true}));
    let response = match select(Box::pin(cancel.changed()), Box::pin(request.send())).await {
        Either::Left(_) => return Err("Cancelled".into()),
        Either::Right((result, _)) => result.map_err(status)?,
    };
    let response = response.error_for_status().map_err(status)?;
    let generated = crate::ai::stream::consume(
        response,
        cancel,
        crate::ai::stream::Protocol::Responses,
        reporter,
    )
    .await?;
    if generation.validate_proposal {
        super::super::ai::validate_generated(&generated)?;
    }
    Ok(())
}
