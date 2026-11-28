use super::store::Store;
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Clone, Serialize, Deserialize)]
pub struct Provider {
    pub id: i64,
    pub name: String,
    pub endpoint: String,
    pub model: String,
    pub temperature: f64,
    pub is_default: bool,
    pub has_key: bool,
}

#[derive(Deserialize)]
pub struct ProviderInput {
    pub id: Option<i64>,
    pub name: String,
    pub endpoint: String,
    pub model: String,
    pub temperature: f64,
    pub is_default: bool,
    pub api_key: Option<String>,
    pub clear_key: bool,
}

pub(super) fn validate_endpoint(endpoint: &str) -> Result<url::Url, String> {
    let mut url =
        url::Url::parse(endpoint).map_err(|_| "Enter a valid provider URL.".to_string())?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("Use an HTTP(S) endpoint without credentials, query or fragment.".into());
    }

    let path = url.path().trim_end_matches('/').to_string();
    url.set_path(&format!("{path}/"));

    Ok(url)
}

pub fn providers(root: &Path) -> Result<Vec<Provider>, String> {
    Store::open(root)?.providers()
}

pub fn clear_default(root: &Path) -> Result<(), String> {
    Store::open(root)?.clear_default()
}

pub fn save(root: &Path, input: ProviderInput) -> Result<i64, String> {
    let endpoint = validate_endpoint(&input.endpoint)?;

    if input.name.trim().is_empty() || !(0.0..=2.0).contains(&input.temperature) {
        return Err("Provide a name and a temperature between 0 and 2.".into());
    }

    if input.api_key.as_ref().is_some_and(|s| !s.is_empty())
        && endpoint.scheme() != "https"
        && !matches!(
            endpoint.host_str(),
            Some("localhost" | "127.0.0.1" | "[::1]" | "::1")
        )
    {
        return Err("API keys require HTTPS for non-local endpoints.".into());
    }

    Store::open(root)?.save_provider(input, endpoint.as_str())
}

pub fn delete(root: &Path, id: i64) -> Result<(), String> {
    Store::open(root)?.delete_provider(id)
}

pub(super) fn config(root: &Path, id: i64) -> Result<(Provider, Option<String>), String> {
    let provider = providers(root)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or("Provider no longer exists.")?;

    let endpoint = validate_endpoint(&provider.endpoint)?;
    if provider.has_key
        && endpoint.scheme() != "https"
        && !matches!(
            endpoint.host_str(),
            Some("localhost" | "127.0.0.1" | "[::1]" | "::1")
        )
    {
        return Err("API keys require HTTPS for non-local endpoints.".into());
    }

    let secret = if provider.has_key {
        Some(Store::secret(id)?)
    } else {
        None
    };

    Ok((provider, secret))
}

pub(super) fn discovery_config(
    root: &Path,
    input: ProviderInput,
) -> Result<(Provider, Option<String>), String> {
    let endpoint = validate_endpoint(&input.endpoint)?;
    let mut secret = input.api_key.filter(|value| !value.is_empty());

    if secret.is_none()
        && !input.clear_key
        && let Some(id) = input.id
    {
        let saved = providers(root)?
            .into_iter()
            .find(|provider| provider.id == id)
            .ok_or("Provider no longer exists.")?;
        if saved.has_key {
            if validate_endpoint(&saved.endpoint)? != endpoint {
                return Err("The endpoint changed. Enter an API key for the new endpoint or remove the stored key before fetching models.".into());
            }
            secret = Some(Store::secret(id)?);
        }
    }

    if secret.is_some()
        && endpoint.scheme() != "https"
        && !matches!(
            endpoint.host_str(),
            Some("localhost" | "127.0.0.1" | "[::1]" | "::1")
        )
    {
        return Err("API keys require HTTPS for non-local endpoints.".into());
    }

    Ok((
        Provider {
            id: input.id.unwrap_or_default(),
            name: input.name,
            endpoint: endpoint.to_string(),
            model: input.model,
            temperature: input.temperature,
            is_default: input.is_default,
            has_key: secret.is_some(),
        },
        secret,
    ))
}
