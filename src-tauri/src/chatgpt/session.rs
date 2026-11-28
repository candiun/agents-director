use super::credentials::{self, Session};
use serde::Deserialize;
use std::{
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

const TOKEN: &str = "https://auth.openai.com/api/accounts/oauth/token";
const REVOKE: &str = "https://auth.openai.com/api/accounts/oauth/revoke";
const RESOURCE: &str = "https://api.openai.com/v1";

#[derive(Deserialize)]
struct Refresh {
    access_token: String,
    refresh_token: String,
    expires_in: u64,
    token_type: String,
    scope: Option<String>,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Could not initialize the ChatGPT connection.".into())
}

async fn load(root: PathBuf) -> Result<Session, String> {
    tauri::async_runtime::spawn_blocking(move || credentials::load(&root))
        .await
        .map_err(|_| "Could not read ChatGPT credentials.")?
}

async fn lease(root: &Path) -> Result<credentials::Lease, String> {
    let owner = uuid::Uuid::new_v4().to_string();
    let deadline = Instant::now() + Duration::from_secs(30);

    loop {
        let result = tauri::async_runtime::spawn_blocking({
            let root = root.to_path_buf();
            let owner = owner.clone();
            move || credentials::try_lease(&root, &owner)
        })
        .await
        .map_err(|_| "Could not coordinate ChatGPT session.")??;
        if let Some(guard) = result {
            return Ok(guard);
        }
        if Instant::now() >= deadline {
            return Err("Another ChatGPT session operation is still running. Try again.".into());
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
}

pub async fn access(root: PathBuf) -> Result<String, String> {
    let session = load(root.clone()).await?;

    if session.expires_at > credentials::now() + 90 {
        return Ok(session.access_token);
    }

    let _guard = lease(&root).await?;
    let mut session = load(root.clone()).await?;
    if session.expires_at > credentials::now() + 90 {
        return Ok(session.access_token);
    }

    let mut response = client()?
        .post(TOKEN)
        .form(&[
            ("grant_type", "refresh_token"),
            ("client_id", session.client_id.as_str()),
            ("refresh_token", session.refresh_token.as_str()),
            ("resource", RESOURCE),
        ])
        .send()
        .await
        .map_err(|_| "Could not refresh the ChatGPT session. Check the connection.")?
        .error_for_status()
        .map_err(|_| "ChatGPT session refresh failed. Sign in again.")?;

    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Could not read the ChatGPT refresh response.")?
    {
        if bytes.len() + chunk.len() > 1_000_000 {
            return Err("ChatGPT refresh response is too large.".into());
        }
        bytes.extend_from_slice(&chunk);
    }

    let next: Refresh = serde_json::from_slice(&bytes)
        .map_err(|_| "Invalid ChatGPT refresh response. Sign in again.")?;
    if !next.token_type.eq_ignore_ascii_case("bearer")
        || next.access_token.is_empty()
        || next.refresh_token.is_empty()
        || next.scope.as_ref().is_some_and(|scope| {
            !scope
                .split_whitespace()
                .any(|v| v == "chatgpt.tokens.use.direct")
        })
    {
        return Err("ChatGPT plan access is unavailable. Sign in again.".into());
    }

    session.access_token = next.access_token;
    session.refresh_token = next.refresh_token;
    session.expires_at = credentials::now().saturating_add(next.expires_in);
    let token = session.access_token.clone();

    tauri::async_runtime::spawn_blocking(move || credentials::save_session(&root, &session))
        .await
        .map_err(|_| "Could not save refreshed ChatGPT credentials.")??;
    Ok(token)
}

pub async fn sign_out(root: PathBuf) -> Result<(), String> {
    let _guard = lease(&root).await?;
    let session = load(root.clone()).await;

    let revoked = match (session, client()) {
        (Ok(session), Ok(client)) => match client
            .post(REVOKE)
            .form(&[
                ("token", session.refresh_token.as_str()),
                ("token_type_hint", "refresh_token"),
                ("client_id", session.client_id.as_str()),
            ])
            .send()
            .await
        {
            Ok(response) => response.status().is_success(),
            Err(_) => false,
        },
        _ => false,
    };

    tauri::async_runtime::spawn_blocking(move || credentials::clear(&root))
        .await
        .map_err(|_| "Could not clear the ChatGPT session.")??;
    if revoked {
        Ok(())
    } else {
        Err("Signed out locally, but OpenAI did not confirm revocation. Disconnect this app in ChatGPT settings.".into())
    }
}
