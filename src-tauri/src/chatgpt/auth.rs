use super::credentials::{self, Session};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header, jwk::JwkSet};
use rand::{TryRng, rngs::SysRng};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    net::TcpListener,
    path::PathBuf,
    time::{Duration, Instant},
};

const AUTHORIZE: &str = "https://auth.openai.com/api/accounts/authorize";
const TOKEN: &str = "https://auth.openai.com/api/accounts/oauth/token";
const JWKS: &str = "https://auth.openai.com/.well-known/jwks.json";
const RESOURCE: &str = "https://api.openai.com/v1";
const SCOPES: &str =
    "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: String,
    id_token: String,
    token_type: String,
    expires_in: u64,
    scope: String,
}

fn random() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    SysRng
        .try_fill_bytes(&mut bytes)
        .map_err(|_| "Could not generate secure random values.")?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Could not initialize sign-in connection.".into())
}

async fn read_json<T: serde::de::DeserializeOwned>(
    mut response: reqwest::Response,
) -> Result<T, String> {
    let status = response.status();
    let mut data = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Could not read the OpenAI response.")?
    {
        if data.len() + chunk.len() > 1_000_000 {
            return Err("OpenAI response is too large.".into());
        }
        data.extend_from_slice(&chunk);
    }

    if !status.is_success() {
        let error: Option<serde_json::Value> = serde_json::from_slice(&data).ok();
        let code = error.as_ref().and_then(|value| {
            value
                .get("error")
                .and_then(|error| error.as_str().or_else(|| error.get("code")?.as_str()))
        });
        return Err(match code {
            Some("invalid_grant") => "The ChatGPT sign-in expired or was already used. Start sign-in again.".into(),
            Some("invalid_client") => "The saved ChatGPT registration was rejected. Use a different ChatGPT account to register again.".into(),
            Some("access_denied") => "ChatGPT sign-in was declined or access was denied.".into(),
            _ => format!("OpenAI returned HTTP {} during sign-in.", status.as_u16()),
        });
    }

    serde_json::from_slice(&data).map_err(|_| "OpenAI returned an invalid sign-in response.".into())
}

fn callback(
    listener: TcpListener,
    expected_state: &str,
    existing_client: Option<&str>,
) -> Result<(String, String), String> {
    listener
        .set_nonblocking(true)
        .map_err(|_| "Could not start the sign-in listener.")?;
    let deadline = Instant::now() + Duration::from_secs(180);
    while Instant::now() < deadline {
        match listener.accept() {
            Ok((mut socket, _)) => {
                let _ = socket.set_read_timeout(Some(Duration::from_secs(2)));
                let mut buf = [0u8; 8192];
                let mut size = 0;
                loop {
                    if Instant::now() >= deadline {
                        break;
                    }
                    match socket.read(&mut buf[size..]) {
                        Ok(0) | Err(_) => break,
                        Ok(count) => {
                            size += count;
                            if size == buf.len()
                                || buf[..size].windows(4).any(|window| window == b"\r\n\r\n")
                            {
                                break;
                            }
                        }
                    }
                }
                if size == buf.len() || !buf[..size].windows(4).any(|window| window == b"\r\n\r\n")
                {
                    continue;
                }
                let request = String::from_utf8_lossy(&buf[..size]);
                let target = request
                    .lines()
                    .next()
                    .and_then(|line| line.strip_prefix("GET "))
                    .and_then(|line| line.split_whitespace().next());
                let parsed = target
                    .and_then(|path| url::Url::parse(&format!("http://127.0.0.1{path}")).ok());
                let Some(url) = parsed.filter(|url| url.path() == "/auth/callback") else {
                    continue;
                };
                let params: std::collections::HashMap<_, _> =
                    url.query_pairs().into_owned().collect();
                if params.get("state").map(String::as_str) != Some(expected_state) {
                    continue;
                }
                let body =
                    "Sign-in received. Return to Agents Director to complete the connection.";
                let _ = write!(
                    socket,
                    "HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                if params.contains_key("error") {
                    return Err("ChatGPT sign-in was declined or cancelled.".into());
                }
                let code = params
                    .get("code")
                    .filter(|s| !s.is_empty())
                    .ok_or("Sign-in did not return an authorization code.")?;
                let client_id = params
                    .get("client_id")
                    .map(String::as_str)
                    .or(existing_client)
                    .filter(|s| {
                        s.starts_with("oaiapp_")
                            && s.len() <= 256
                            && s.chars()
                                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
                    })
                    .ok_or("Sign-in did not return a valid client ID.")?;
                if existing_client.is_some_and(|expected| expected != client_id) {
                    return Err(
                        "The ChatGPT client ID did not match the saved registration.".into(),
                    );
                }
                return Ok((code.clone(), client_id.to_owned()));
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(100))
            }
            Err(_) => return Err("The sign-in listener failed.".into()),
        }
    }
    Err("ChatGPT sign-in timed out. Try again.".into())
}

pub async fn sign_in(root: PathBuf, new_account: bool) -> Result<(), String> {
    if tauri::async_runtime::spawn_blocking({
        let root = root.clone();
        move || credentials::account(&root)
    })
    .await
    .map_err(|_| "Could not check ChatGPT settings.")??
    .is_some()
    {
        return Err("Sign out of the current ChatGPT account before connecting another.".into());
    }
    let host = tauri::async_runtime::spawn_blocking({
        let root = root.clone();
        move || credentials::host(&root)
    })
    .await
    .map_err(|_| "Could not prepare sign-in.")??;
    let registration = if new_account {
        None
    } else {
        tauri::async_runtime::spawn_blocking({
            let root = root.clone();
            move || credentials::registration(&root)
        })
        .await
        .map_err(|_| "Could not load ChatGPT registration.")??
    };
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|_| "Could not open the local sign-in listener.")?;
    let redirect = format!(
        "http://127.0.0.1:{}/auth/callback",
        listener
            .local_addr()
            .map_err(|_| "Could not start sign-in.")?
            .port()
    );
    let state = random()?;
    let nonce = random()?;
    let verifier = random()?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let mut url = url::Url::parse(AUTHORIZE).map_err(|_| "Invalid authorization URL.")?;
    url.query_pairs_mut().extend_pairs([
        (
            "client_id",
            registration
                .as_ref()
                .map(|item| item.0.as_str())
                .unwrap_or("dynamic_agent_client"),
        ),
        ("ext_agent_host_id", host.as_str()),
        ("response_type", "code"),
        ("redirect_uri", redirect.as_str()),
        ("scope", SCOPES),
        ("resource", RESOURCE),
        ("state", state.as_str()),
        ("nonce", nonce.as_str()),
        ("code_challenge_method", "S256"),
        ("code_challenge", challenge.as_str()),
    ]);
    if registration.is_none() {
        url.query_pairs_mut()
            .append_pair("agent_name_hint", "Agents Director");
    }
    tauri_plugin_opener::open_url(url.as_str(), None::<&str>)
        .map_err(|_| "Could not open the browser for ChatGPT sign-in.")?;
    let existing_client = registration.as_ref().map(|item| item.0.clone());
    let (code, client_id) = tauri::async_runtime::spawn_blocking(move || {
        callback(listener, &state, existing_client.as_deref())
    })
    .await
    .map_err(|_| "Sign-in listener stopped.")??;
    let client = client()?;
    let tokens: TokenResponse = read_json(
        client
            .post(TOKEN)
            .form(&[
                ("grant_type", "authorization_code"),
                ("client_id", client_id.as_str()),
                ("code", code.as_str()),
                ("code_verifier", verifier.as_str()),
                ("redirect_uri", redirect.as_str()),
                ("resource", RESOURCE),
            ])
            .send()
            .await
            .map_err(|_| "Could not connect to OpenAI to complete sign-in.")?,
    )
    .await?;
    if !tokens.token_type.eq_ignore_ascii_case("bearer")
        || !tokens
            .scope
            .split_whitespace()
            .any(|s| s == "chatgpt.tokens.use.direct")
        || tokens.access_token.is_empty()
        || tokens.refresh_token.is_empty()
    {
        return Err("ChatGPT plan usage was not authorized.".into());
    }
    let header =
        decode_header(&tokens.id_token).map_err(|_| "Could not verify the ChatGPT identity.")?;
    if header.alg != Algorithm::RS256 {
        return Err("Unsupported ChatGPT identity signature.".into());
    }
    let kid = header.kid.ok_or("ChatGPT identity has no signing key.")?;
    let keys: JwkSet = read_json(
        client
            .get(JWKS)
            .send()
            .await
            .map_err(|_| "Could not retrieve OpenAI signing keys.")?,
    )
    .await?;
    let signing_key = keys
        .find(&kid)
        .ok_or("ChatGPT identity signing key is unknown.")?;
    let decoding_key =
        DecodingKey::from_jwk(signing_key).map_err(|_| "Invalid ChatGPT identity signing key.")?;
    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_audience(&[&client_id]);
    validation.set_issuer(&["https://auth.openai.com"]);
    validation.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);
    let claims = decode::<serde_json::Value>(&tokens.id_token, &decoding_key, &validation)
        .map_err(|_| "Could not verify the ChatGPT identity.")?
        .claims;
    if claims.get("nonce").and_then(|v| v.as_str()) != Some(nonce.as_str()) {
        return Err("ChatGPT sign-in nonce did not match.".into());
    }
    let subject = claims
        .get("sub")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .ok_or("ChatGPT identity is missing.")?
        .to_owned();
    if registration.as_ref().is_some_and(|item| item.1 != subject) {
        return Err("The ChatGPT account does not match the saved registration. Choose a different account in settings.".into());
    }
    let email = claims
        .get("email")
        .and_then(|v| v.as_str())
        .map(str::to_owned);
    let session = Session {
        client_id,
        subject,
        email,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        id_token: tokens.id_token,
        expires_at: credentials::now().saturating_add(tokens.expires_in),
    };
    tauri::async_runtime::spawn_blocking(move || credentials::save_session(&root, &session))
        .await
        .map_err(|_| "Could not save ChatGPT credentials.")??;
    Ok(())
}
