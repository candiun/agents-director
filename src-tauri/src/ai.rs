mod openai;
mod prompts;
mod providers;
mod store;
pub(crate) mod stream;

use serde::Deserialize;
use std::{collections::HashMap, sync::Mutex};
use tokio::sync::watch;

pub(crate) use openai::generate;
pub use openai::models;
pub(crate) use prompts::{PLAYGROUND_ANALYSIS_SYSTEM_PROMPT, playground_analysis};
pub use prompts::{prompts, resolve, save_prompt};
pub(crate) use providers::config;
pub use providers::{Provider, ProviderInput, clear_default, delete, providers, save};

pub(crate) const MAX_RESPONSE: usize = 2_000_000;
pub(crate) const SYSTEM_PROMPT: &str = include_str!("../../templates/ai-system-prompt.txt");
pub(crate) const INSTRUCTION_ANALYSIS_SYSTEM_PROMPT: &str =
    include_str!("../../templates/instruction-analysis-system-prompt.txt");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerationInput {
    pub id: i64,
    pub request_id: String,
    pub operation: String,
    pub template: String,
    pub context: HashMap<String, String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaygroundInput {
    pub id: i64,
    pub request_ids: [String; 2],
    pub instructions: [String; 2],
    pub prompt: String,
    pub model: String,
    pub endpoint: String,
    pub temperature: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaygroundAnalysisInput {
    pub id: i64,
    pub request_id: String,
    pub prompt: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstructionAnalysisInput {
    pub id: i64,
    pub request_id: String,
    pub document_name: String,
    pub content: String,
}

pub(crate) struct Generation {
    pub instructions: String,
    pub prompt: String,
    pub validate_proposal: bool,
}
#[derive(Default)]
pub struct Requests(pub Mutex<HashMap<String, (i64, watch::Sender<bool>)>>);
pub(crate) fn validate_generated(generated: &str) -> Result<(), String> {
    let value: serde_json::Value = serde_json::from_str(generated)
        .map_err(|_| "Provider returned invalid JSON. Inspect the raw response.")?;
    if value.get("markdown").and_then(|v| v.as_str()).is_none()
        || !value
            .get("conflicts")
            .and_then(|v| v.as_array())
            .is_some_and(|items| items.iter().all(|item| item.is_string()))
    {
        return Err("Provider returned an invalid response. Inspect the raw response.".into());
    }
    Ok(())
}
