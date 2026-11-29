use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;
use url::Url;

#[derive(Serialize)]
pub struct SourceDocument {
    pub source_url: String,
    pub repository: String,
    pub path: String,
    pub revision: String,
    pub content: String,
}

pub async fn preview(repository: &str, revision: Option<&str>) -> Result<SourceDocument, String> {
    let url = Url::parse(repository).map_err(|error| error.to_string())?;
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || url.port().is_some()
    {
        return Err("Enter an HTTPS GitHub repository URL.".into());
    }

    let parts: Vec<String> = url
        .path_segments()
        .ok_or("Invalid repository URL")?
        .filter(|part| !part.is_empty())
        .map(|part| {
            percent_encoding::percent_decode_str(part)
                .decode_utf8()
                .map(|value| value.into_owned())
                .map_err(|error| error.to_string())
        })
        .collect::<Result<_, _>>()?;
    if parts.len() < 2
        || parts[..2].iter().any(|part| {
            !part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        })
    {
        return Err("Enter a GitHub URL in the form https://github.com/owner/repository.".into());
    }

    let owner = &parts[0];
    let repo = parts[1].strip_suffix(".git").unwrap_or(&parts[1]);
    if repo.is_empty() || owner == "." || owner == ".." || repo == "." || repo == ".." {
        return Err("Invalid GitHub repository name.".into());
    }

    let client = reqwest::Client::builder()
        .user_agent("agents-director")
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())?;

    let base = format!("https://api.github.com/repos/{owner}/{repo}");
    let (sha, path) = if parts.len() == 2 {
        (
            resolve_revision(&client, &base, revision).await?,
            "AGENTS.md".to_owned(),
        )
    } else {
        if parts.len() < 5 || parts[2] != "blob" || parts.len() > 24 {
            return Err("Enter a repository URL or a GitHub file URL.".into());
        }
        let mut found = None;
        for end in (4..parts.len()).rev() {
            let candidate = parts[3..end].join("/");
            match resolve_revision(&client, &base, Some(&candidate)).await {
                Ok(sha) => {
                    found = Some((sha, parts[end..].join("/")));
                    break;
                }
                Err(error) if error == "Revision not found." => {}
                Err(error) => return Err(error),
            }
        }
        found.ok_or("GitHub could not resolve the file's branch or revision.")?
    };

    if !path.to_ascii_lowercase().ends_with(".md")
        || path
            .split('/')
            .any(|part| part.is_empty() || part == "." || part == "..")
    {
        return Err("Choose a Markdown file in the repository.".into());
    }

    let mut file_url =
        Url::parse(&format!("{base}/contents/")).map_err(|error| error.to_string())?;
    file_url
        .path_segments_mut()
        .map_err(|_| "Invalid repository path.")?
        .pop_if_empty()
        .extend(path.split('/'));

    let file: Value = client
        .get(file_url)
        .query(&[("ref", &sha)])
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;

    if file["type"] != "file" || file["size"].as_u64().unwrap_or(u64::MAX) > 1_000_000 {
        return Err("The file must be a regular file under 1 MB.".into());
    }

    let encoded = file["content"]
        .as_str()
        .ok_or("GitHub returned no file content.")?
        .replace(['\n', '\r'], "");
    let bytes = STANDARD
        .decode(encoded)
        .map_err(|error| error.to_string())?;
    let content = String::from_utf8(bytes).map_err(|error| error.to_string())?;

    Ok(SourceDocument {
        source_url: repository.to_owned(),
        repository: format!("https://github.com/{owner}/{repo}"),
        path,
        revision: sha,
        content,
    })
}

async fn resolve_revision(
    client: &reqwest::Client,
    base: &str,
    revision: Option<&str>,
) -> Result<String, String> {
    let mut request = client
        .get(format!("{base}/commits"))
        .query(&[("per_page", "1")]);
    if let Some(revision) = revision.filter(|value| !value.trim().is_empty()) {
        request = request.query(&[("sha", revision.trim())]);
    }
    let response = request.send().await.map_err(|error| error.to_string())?;
    if matches!(response.status().as_u16(), 404 | 422) {
        return Err("Revision not found.".into());
    }
    let commits: Value = response
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;
    commits
        .get(0)
        .and_then(|commit| commit["sha"].as_str())
        .filter(|sha| sha.len() == 40 && sha.bytes().all(|byte| byte.is_ascii_hexdigit()))
        .map(str::to_owned)
        .ok_or_else(|| "Revision not found.".into())
}
