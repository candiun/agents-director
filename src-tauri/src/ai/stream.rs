use eventsource_stream::Eventsource;
use futures_util::StreamExt;
use futures_util::future::{Either, select};
use serde::Deserialize;
use tauri::{AppHandle, Emitter};
use tokio::sync::watch;

use super::MAX_RESPONSE;

pub enum Protocol {
    ChatCompletions,
    Responses,
}

#[derive(Deserialize)]
struct ChatEvent {
    #[serde(default)]
    choices: Vec<Choice>,
    usage: Option<serde_json::Value>,
}

#[derive(Deserialize)]
struct Choice {
    delta: Option<Delta>,
    finish_reason: Option<String>,
}

#[derive(Deserialize)]
struct Delta {
    content: Option<String>,
}

pub struct Reporter {
    app: AppHandle,
    id: String,
    report_usage: bool,
}

impl Reporter {
    pub fn new(app: AppHandle, id: String, report_usage: bool) -> Self {
        Self {
            app,
            id,
            report_usage,
        }
    }

    pub fn emit(&self, kind: &str, text: &str) {
        let _ = self.app.emit_to(
            "main",
            "ai-stream",
            serde_json::json!({
                "id": self.id, "kind": kind, "text": text,
            }),
        );
    }

    pub fn finish(&self, result: Result<(), String>) {
        match result {
            Ok(()) => self.emit("done", ""),
            Err(reason) if reason == "Cancelled" => self.emit("cancelled", ""),
            Err(reason) => self.emit("error", &reason),
        }
    }
}

pub async fn consume(
    response: reqwest::Response,
    cancel: &mut watch::Receiver<bool>,
    protocol: Protocol,
    reporter: &Reporter,
) -> Result<String, String> {
    let mut total = 0usize;
    let bytes = response.bytes_stream().map(move |chunk| {
        let chunk = chunk.map_err(|_| "Provider stream failed.")?;
        total = total.saturating_add(chunk.len());
        if total > MAX_RESPONSE {
            return Err("Provider response exceeds 2 MB.");
        }

        Ok(chunk)
    });

    let mut events = Box::pin(bytes.eventsource());
    let mut generated = String::new();
    let mut finished = false;
    let mut done = false;

    loop {
        let event = match select(Box::pin(cancel.changed()), Box::pin(events.next())).await {
            Either::Left(_) => return Err("Cancelled".into()),
            Either::Right((event, _)) => event,
        };
        let Some(event) = event else { break };
        let event = event.map_err(|error| format!("Provider stream failed: {error}"))?;

        if event.data == "[DONE]" {
            done = true;
            continue;
        }

        match protocol {
            Protocol::ChatCompletions => {
                let event: ChatEvent =
                    serde_json::from_str(&event.data).map_err(|_| "Malformed provider stream.")?;
                if reporter.report_usage
                    && let Some(usage) = &event.usage
                {
                    reporter.emit("usage", &serde_json::json!({"input":usage.get("prompt_tokens"),"output":usage.get("completion_tokens"),"total":usage.get("total_tokens")}).to_string());
                }
                if let Some(choice) = event.choices.first() {
                    if let Some(text) = choice
                        .delta
                        .as_ref()
                        .and_then(|delta| delta.content.as_deref())
                    {
                        generated.push_str(text);
                        reporter.emit("chunk", text);
                    }

                    if let Some(reason) = &choice.finish_reason {
                        if reason != "stop" {
                            return Err(format!(
                                "Provider stopped before completing the response: {reason}."
                            ));
                        }
                        finished = true;
                    }
                }
            }
            Protocol::Responses => {
                let event: serde_json::Value =
                    serde_json::from_str(&event.data).map_err(|_| "Malformed provider stream.")?;
                match event.get("type").and_then(|value| value.as_str()) {
                    Some("response.output_text.delta") => {
                        if let Some(text) = event.get("delta").and_then(|value| value.as_str()) {
                            generated.push_str(text);
                            reporter.emit("chunk", text);
                        }
                    }
                    Some("response.completed") => {
                        if reporter.report_usage
                            && let Some(usage) = event.pointer("/response/usage")
                        {
                            reporter.emit("usage", &serde_json::json!({"input":usage.get("input_tokens"),"output":usage.get("output_tokens"),"total":usage.get("total_tokens")}).to_string());
                        }
                        finished = true;
                    }
                    Some("response.failed" | "response.incomplete" | "error") => {
                        let code = event
                            .pointer("/response/error/code")
                            .or_else(|| event.pointer("/error/code"))
                            .and_then(|value| value.as_str())
                            .unwrap_or("");
                        return Err(if code.starts_with("subscription_sharing_usage_") {
                            "ChatGPT plan usage is unavailable or its limit was reached. Check ChatGPT settings for usage and limits."
                        } else {
                            "ChatGPT did not complete the request."
                        }.into());
                    }
                    _ => {}
                }
            }
        }
    }

    if !finished || matches!(protocol, Protocol::ChatCompletions) && !done {
        return Err("Provider returned an incomplete stream.".into());
    }

    Ok(generated)
}
