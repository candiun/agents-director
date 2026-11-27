use serde::{Deserialize, Serialize};
use std::time::Duration;

const BASE: &str = "https://api.skillmd.com";
const PAGE_SIZE: usize = 20;
const MAX_RESPONSE: usize = 1_000_000;

#[derive(Deserialize, Serialize)]
pub struct Skill {
    pub slug: String,
    pub title: String,
    pub description: String,
}

#[derive(Deserialize)]
struct SearchResponse {
    items: Vec<Skill>,
}

#[derive(Deserialize)]
struct Detail {
    source_repo: Option<String>,
    commit_sha: Option<String>,
}

#[derive(Serialize)]
pub struct SkillPage {
    pub items: Vec<Skill>,
    pub has_more: bool,
}

#[derive(Serialize)]
pub struct SkillDocument {
    pub url: String,
    pub source_repo: Option<String>,
    pub revision: Option<String>,
    pub content: String,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("agents-director")
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())
}

async fn bounded(mut response: reqwest::Response) -> Result<Vec<u8>, String> {
    response = response
        .error_for_status()
        .map_err(|error| error.to_string())?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        if bytes.len() + chunk.len() > MAX_RESPONSE {
            return Err("The marketplace response exceeds 1 MB.".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

pub async fn search(query: &str, offset: usize) -> Result<SkillPage, String> {
    let query = query.trim();
    let client = client()?;
    let endpoint = if query.is_empty() { "skills" } else { "search" };
    let response = client
        .get(format!("{BASE}/v1/{endpoint}"))
        .query(&[
            ("q", query),
            ("limit", &PAGE_SIZE.to_string()),
            ("offset", &offset.to_string()),
        ])
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let result: SearchResponse = serde_json::from_slice(&bounded(response).await?)
        .map_err(|error| format!("Invalid marketplace response: {error}"))?;
    let has_more = result.items.len() == PAGE_SIZE;
    Ok(SkillPage {
        items: result.items,
        has_more,
    })
}

pub async fn popular(range: &str) -> Result<Vec<Skill>, String> {
    if !matches!(range, "30d" | "all") {
        return Err("Unsupported leaderboard range.".into());
    }
    let response = client()?
        .get(format!("{BASE}/api/leaderboard"))
        .query(&[("range", range)])
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let result: SearchResponse = serde_json::from_slice(&bounded(response).await?)
        .map_err(|error| format!("Invalid marketplace leaderboard: {error}"))?;
    Ok(result.items.into_iter().take(8).collect())
}

pub async fn preview(slug: &str) -> Result<SkillDocument, String> {
    let parts: Vec<_> = slug.split('/').collect();
    if parts.len() != 2
        || parts.iter().any(|part| {
            part.is_empty()
                || *part == "."
                || *part == ".."
                || !part
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        })
    {
        return Err("Invalid marketplace skill identifier.".into());
    }
    let client = client()?;
    let detail = client
        .get(format!("{BASE}/v1/skills/{slug}"))
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let detail: Detail = serde_json::from_slice(&bounded(detail).await?)
        .map_err(|error| format!("Invalid marketplace detail: {error}"))?;
    let url = format!("{BASE}/api/skills/{slug}/raw");
    let response = client
        .get(&url)
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let content = String::from_utf8(bounded(response).await?).map_err(|error| error.to_string())?;
    Ok(SkillDocument {
        url,
        source_repo: detail.source_repo,
        revision: detail.commit_sha,
        content,
    })
}
