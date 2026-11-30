use super::{MAX_RESPONSE, store::Store};
use std::{collections::HashMap, path::Path};

pub(crate) const PLAYGROUND_ANALYSIS_SYSTEM_PROMPT: &str =
    include_str!("../../../templates/playground-analysis-system-prompt.txt");
const PLAYGROUND_ANALYSIS_DEFAULT_PROMPT: &str =
    include_str!("../../../templates/playground-analysis-prompt.txt");
const PLAYGROUND_ANALYSIS_OPERATION: &str = "playground_analysis";

fn prompt_variables(
    operation: &str,
) -> Result<(&'static [&'static str], &'static [&'static str]), String> {
    match operation {
        "improve" => Ok((
            &["document", "document_name", "user_instruction"],
            &["document"],
        )),
        "reduce" => Ok((
            &[
                "document",
                "document_name",
                "target_tokens",
                "user_instruction",
            ],
            &["document"],
        )),
        "rewrite" => Ok((&["selection", "user_instruction"], &["selection"])),
        "merge" => Ok((
            &[
                "document",
                "document_name",
                "reference",
                "reference_name",
                "user_instruction",
            ],
            &["document", "reference"],
        )),
        "custom" => Ok((
            &["document", "document_name", "user_instruction"],
            &["document", "user_instruction"],
        )),
        PLAYGROUND_ANALYSIS_OPERATION => Ok((&[], &[])),
        _ => Err("Unknown AI operation.".into()),
    }
}

pub fn prompts(root: &Path) -> Result<HashMap<String, String>, String> {
    Store::open(root)?.prompts()
}

pub fn save_prompt(root: &Path, operation: &str, template: Option<String>) -> Result<(), String> {
    prompt_variables(operation)?;

    if template.as_ref().is_some_and(|value| value.len() > 100_000) {
        return Err("Prompt template is too large.".into());
    }

    Store::open(root)?.save_prompt(operation, template)
}

pub(crate) fn playground_analysis(root: &Path, input: &str) -> Result<String, String> {
    if input.trim().is_empty() || input.len() > MAX_RESPONSE {
        return Err("Comparison input is empty or too large.".into());
    }
    let comparison = input.trim();
    if !comparison.starts_with('{')
        || serde_json::from_str::<serde::de::IgnoredAny>(comparison).is_err()
    {
        return Err("Comparison input must be a valid JSON object.".into());
    }

    let guidance = Store::open(root)?
        .prompt(PLAYGROUND_ANALYSIS_OPERATION)?
        .unwrap_or_else(|| PLAYGROUND_ANALYSIS_DEFAULT_PROMPT.to_owned());
    let guidance =
        serde_json::to_string(&guidance).map_err(|_| "Unable to encode evaluation guidance.")?;
    const PREFIX: &str = r#"{"evaluationGuidance":"#;
    const COMPARISON: &str = r#","comparison":"#;
    let prompt_len = PREFIX
        .len()
        .saturating_add(guidance.len())
        .saturating_add(COMPARISON.len())
        .saturating_add(comparison.len())
        .saturating_add(1);
    if prompt_len.saturating_add(PLAYGROUND_ANALYSIS_SYSTEM_PROMPT.len()) > MAX_RESPONSE {
        return Err("Comparison input is empty or too large.".into());
    }

    let mut prompt = String::with_capacity(prompt_len);
    prompt.push_str(PREFIX);
    prompt.push_str(&guidance);
    prompt.push_str(COMPARISON);
    prompt.push_str(comparison);
    prompt.push('}');
    Ok(prompt)
}

pub fn resolve(
    operation: &str,
    template: &str,
    context: &HashMap<String, String>,
) -> Result<String, String> {
    let (allowed, required) = prompt_variables(operation)?;

    for name in required {
        if !context
            .get(*name)
            .is_some_and(|value| !value.trim().is_empty())
        {
            return Err(format!("Missing required context: {name}."));
        }
        if !template.contains(&format!("{{{{{name}}}}}")) {
            return Err(format!("Prompt must include {{{{{name}}}}}."));
        }
    }

    let mut output = String::new();
    let mut rest = template;

    while let Some(start) = rest.find("{{") {
        output.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        let end = after.find("}}").ok_or("Unclosed prompt variable.")?;
        let name = &after[..end];
        if !allowed.contains(&name) {
            return Err(format!("Unknown prompt variable: {name}."));
        }
        if let Some(value) = context.get(name) {
            output.push_str(value);
        }
        rest = &after[end + 2..];
        if output.len() > MAX_RESPONSE {
            return Err("Request is too large.".into());
        }
    }

    output.push_str(rest);
    if output.len() > MAX_RESPONSE {
        return Err("Request is too large.".into());
    }

    Ok(output)
}
