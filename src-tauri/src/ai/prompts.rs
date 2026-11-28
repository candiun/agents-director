use super::{MAX_RESPONSE, store::Store};
use std::{collections::HashMap, path::Path};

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
