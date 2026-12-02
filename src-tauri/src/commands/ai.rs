use crate::{AppData, ai, chatgpt};
use tauri::{Manager, State};

#[derive(Default)]
pub(crate) struct ChatgptLogin(std::sync::atomic::AtomicBool);
#[derive(Default)]
pub(crate) struct ChatgptSignout(std::sync::atomic::AtomicBool);
struct ResetFlag<'a>(&'a std::sync::atomic::AtomicBool);
impl Drop for ResetFlag<'_> {
    fn drop(&mut self) {
        self.0.store(false, std::sync::atomic::Ordering::Release);
    }
}

#[tauri::command]
pub(crate) async fn ai_providers(data: State<'_, AppData>) -> Result<Vec<ai::Provider>, String> {
    let root = data.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut providers = ai::providers(&root)?;
        if let Some(account) = chatgpt::credentials::account(&root)? {
            providers.push(ai::Provider {
                id: chatgpt::PROVIDER_ID,
                name: account
                    .email
                    .map(|email| format!("ChatGPT ({email})"))
                    .unwrap_or_else(|| "ChatGPT".into()),
                endpoint: "https://api.openai.com/v1".into(),
                model: account.model,
                temperature: 0.0,
                is_default: account.is_default,
                has_key: false,
            });
        }
        Ok(providers)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub(crate) async fn ai_save_provider(
    data: State<'_, AppData>,
    input: ai::ProviderInput,
) -> Result<i64, String> {
    let root = data.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if input.id == Some(chatgpt::PROVIDER_ID) {
            chatgpt::credentials::set_preferences(&root, &input.model, input.is_default)?;
            if input.is_default {
                ai::clear_default(&root)?;
            }
            Ok(chatgpt::PROVIDER_ID)
        } else {
            if input.is_default && chatgpt::credentials::account(&root)?.is_some() {
                chatgpt::credentials::set_default(&root, false)?;
            }
            ai::save(&root, input)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub(crate) async fn ai_delete_provider(data: State<'_, AppData>, id: i64) -> Result<(), String> {
    let root = data.0.clone();
    tauri::async_runtime::spawn_blocking(move || ai::delete(&root, id))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub(crate) async fn ai_models(
    data: State<'_, AppData>,
    input: ai::ProviderInput,
) -> Result<Vec<String>, String> {
    if input.id == Some(chatgpt::PROVIDER_ID) {
        Ok(chatgpt::inference::models(data.0.clone())
            .await?
            .into_iter()
            .map(|model| model.slug)
            .collect())
    } else {
        ai::models(data.0.clone(), input).await
    }
}
#[tauri::command]
pub(crate) async fn chatgpt_models(
    data: State<'_, AppData>,
) -> Result<Vec<chatgpt::inference::Model>, String> {
    chatgpt::inference::models(data.0.clone()).await
}
#[tauri::command]
pub(crate) async fn chatgpt_sign_in(
    data: State<'_, AppData>,
    state: State<'_, ChatgptLogin>,
    signout: State<'_, ChatgptSignout>,
    new_account: bool,
) -> Result<(), String> {
    use std::sync::atomic::Ordering;
    if state
        .0
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("ChatGPT sign-in is already in progress.".into());
    }
    let _reset = ResetFlag(&state.0);
    if signout.0.load(Ordering::SeqCst) {
        return Err("ChatGPT sign-out is in progress. Try again when it finishes.".into());
    }
    chatgpt::auth::sign_in(data.0.clone(), new_account).await
}
#[tauri::command]
pub(crate) async fn chatgpt_sign_out(
    data: State<'_, AppData>,
    requests: State<'_, ai::Requests>,
    state: State<'_, ChatgptSignout>,
    login: State<'_, ChatgptLogin>,
) -> Result<(), String> {
    use std::sync::atomic::Ordering;
    {
        let running = requests
            .0
            .lock()
            .map_err(|_| "Could not stop ChatGPT requests.")?;
        if state
            .0
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err("ChatGPT sign-out is already in progress.".into());
        }
        if login.0.load(Ordering::SeqCst) {
            state.0.store(false, Ordering::Release);
            return Err("ChatGPT sign-in is in progress. Complete it before signing out.".into());
        }
        for (provider_id, cancel) in running.values() {
            if *provider_id == chatgpt::PROVIDER_ID {
                let _ = cancel.send(true);
            }
        }
    }
    let _reset = ResetFlag(&state.0);
    chatgpt::session::sign_out(data.0.clone()).await
}
#[tauri::command]
pub(crate) async fn ai_prompts(
    data: State<'_, AppData>,
) -> Result<std::collections::HashMap<String, String>, String> {
    let root = data.0.clone();
    tauri::async_runtime::spawn_blocking(move || ai::prompts(&root))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub(crate) async fn ai_save_prompt(
    data: State<'_, AppData>,
    operation: String,
    template: Option<String>,
) -> Result<(), String> {
    let root = data.0.clone();
    tauri::async_runtime::spawn_blocking(move || ai::save_prompt(&root, &operation, template))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub(crate) fn ai_start(
    app: tauri::AppHandle,
    data: State<'_, AppData>,
    requests: State<'_, ai::Requests>,
    signout: State<'_, ChatgptSignout>,
    input: ai::GenerationInput,
) -> Result<(), String> {
    let ai::GenerationInput {
        id,
        request_id,
        operation,
        template,
        context,
    } = input;
    let prompt = ai::resolve(&operation, &template, &context)?;
    start_generation(
        app,
        data,
        requests,
        signout,
        id,
        request_id,
        ai::Generation {
            instructions: ai::SYSTEM_PROMPT.to_owned(),
            prompt,
            validate_proposal: true,
        },
    )
}

#[tauri::command]
pub(crate) async fn playground_start(
    app: tauri::AppHandle,
    data: State<'_, AppData>,
    requests: State<'_, ai::Requests>,
    signout: State<'_, ChatgptSignout>,
    input: ai::PlaygroundInput,
) -> Result<(), String> {
    if input.prompt.trim().is_empty() {
        return Err("A task is required.".into());
    }
    if input
        .instructions
        .iter()
        .any(|value| value.len().saturating_add(input.prompt.len()) > ai::MAX_RESPONSE)
    {
        return Err("Request is too large.".into());
    }
    let root = data.0.clone();
    let id = input.id;
    let config_root = root.clone();
    let frozen = tauri::async_runtime::spawn_blocking(move || {
        if id == chatgpt::PROVIDER_ID {
            let account = chatgpt::credentials::account(&config_root)?
                .ok_or("Sign in with ChatGPT first.")?;
            Ok::<_, String>((None, Some(account.model)))
        } else {
            Ok((Some(ai::config(&config_root, id)?), None))
        }
    })
    .await
    .map_err(|_| "Could not read provider settings.")??;
    let settings_match = if let Some((provider, _)) = &frozen.0 {
        provider.model == input.model
            && provider.endpoint == input.endpoint
            && provider.temperature == input.temperature
    } else {
        frozen.1.as_deref() == Some(input.model.as_str())
            && input.endpoint == "https://api.openai.com/v1"
    };
    if !settings_match {
        return Err("Provider settings changed. Reopen the Playground to refresh them.".into());
    }
    let [first, second] = input.request_ids;
    if first == second || first.is_empty() || second.is_empty() {
        return Err("Each request needs a unique identifier.".into());
    }
    let (first_tx, first_rx) = tokio::sync::watch::channel(false);
    let (second_tx, second_rx) = tokio::sync::watch::channel(false);
    {
        let mut running = requests.0.lock().map_err(|e| e.to_string())?;
        if id == chatgpt::PROVIDER_ID && signout.0.load(std::sync::atomic::Ordering::Acquire) {
            return Err("ChatGPT sign-out is in progress.".into());
        }
        if running.contains_key(&first) || running.contains_key(&second) {
            return Err("Request is already running.".into());
        }
        running.insert(first.clone(), (id, first_tx));
        running.insert(second.clone(), (id, second_tx));
    }
    let [instructions_a, instructions_b] = input.instructions;
    let generation_a = ai::Generation {
        instructions: instructions_a,
        prompt: input.prompt.clone(),
        validate_proposal: false,
    };
    let generation_b = ai::Generation {
        instructions: instructions_b,
        prompt: input.prompt,
        validate_proposal: false,
    };
    tauri::async_runtime::spawn(async move {
        if id == chatgpt::PROVIDER_ID {
            futures_util::future::join(
                chatgpt::inference::generate(
                    app.clone(),
                    root.clone(),
                    first.clone(),
                    generation_a,
                    frozen.1.clone(),
                    first_rx,
                ),
                chatgpt::inference::generate(
                    app.clone(),
                    root,
                    second.clone(),
                    generation_b,
                    frozen.1,
                    second_rx,
                ),
            )
            .await;
        } else {
            futures_util::future::join(
                ai::generate(
                    app.clone(),
                    root.clone(),
                    id,
                    first.clone(),
                    generation_a,
                    frozen.0.clone(),
                    first_rx,
                ),
                ai::generate(
                    app.clone(),
                    root,
                    id,
                    second.clone(),
                    generation_b,
                    frozen.0,
                    second_rx,
                ),
            )
            .await;
        }
        if let Ok(mut running) = app.state::<ai::Requests>().0.lock() {
            running.remove(&first);
            running.remove(&second);
        }
    });
    Ok(())
}

fn start_generation(
    app: tauri::AppHandle,
    data: State<'_, AppData>,
    requests: State<'_, ai::Requests>,
    signout: State<'_, ChatgptSignout>,
    id: i64,
    request_id: String,
    generation: ai::Generation,
) -> Result<(), String> {
    let (tx, rx) = tokio::sync::watch::channel(false);
    let mut running = requests.0.lock().map_err(|e| e.to_string())?;
    if id == chatgpt::PROVIDER_ID && signout.0.load(std::sync::atomic::Ordering::Acquire) {
        return Err("ChatGPT sign-out is in progress.".into());
    }
    if running.contains_key(&request_id) {
        return Err("Request is already running.".into());
    }
    running.insert(request_id.clone(), (id, tx));
    let root = data.0.clone();
    tauri::async_runtime::spawn(async move {
        if id == chatgpt::PROVIDER_ID {
            chatgpt::inference::generate(
                app.clone(),
                root,
                request_id.clone(),
                generation,
                None,
                rx,
            )
            .await;
        } else {
            ai::generate(
                app.clone(),
                root,
                id,
                request_id.clone(),
                generation,
                None,
                rx,
            )
            .await;
        }
        if let Ok(mut running) = app.state::<ai::Requests>().0.lock() {
            running.remove(&request_id);
        }
    });
    Ok(())
}

#[tauri::command]
pub(crate) async fn playground_analyze(
    app: tauri::AppHandle,
    data: State<'_, AppData>,
    requests: State<'_, ai::Requests>,
    signout: State<'_, ChatgptSignout>,
    input: ai::PlaygroundAnalysisInput,
) -> Result<(), String> {
    if input.request_id.is_empty() {
        return Err("A request identifier is required.".into());
    }
    let root = data.0.clone();
    let comparison = input.prompt;
    let prompt =
        tauri::async_runtime::spawn_blocking(move || ai::playground_analysis(&root, &comparison))
            .await
            .map_err(|e| e.to_string())??;
    start_generation(
        app,
        data,
        requests,
        signout,
        input.id,
        input.request_id,
        ai::Generation {
            instructions: ai::PLAYGROUND_ANALYSIS_SYSTEM_PROMPT.into(),
            prompt,
            validate_proposal: false,
        },
    )
}

#[tauri::command]
pub(crate) fn analyze_instruction_file(
    app: tauri::AppHandle,
    data: State<'_, AppData>,
    requests: State<'_, ai::Requests>,
    signout: State<'_, ChatgptSignout>,
    input: ai::InstructionAnalysisInput,
) -> Result<(), String> {
    if input.request_id.is_empty() {
        return Err("A request identifier is required.".into());
    }
    let document_name = serde_json::to_string(&input.document_name)
        .map_err(|_| "Unable to encode document name.")?;
    let content =
        serde_json::to_string(&input.content).map_err(|_| "Unable to encode document content.")?;
    let prompt = format!(
        "<document_name_json>\n{document_name}\n</document_name_json>\n\
         <document_content_json>\n{content}\n</document_content_json>"
    );
    start_generation(
        app,
        data,
        requests,
        signout,
        input.id,
        input.request_id,
        ai::Generation {
            instructions: ai::INSTRUCTION_ANALYSIS_SYSTEM_PROMPT.into(),
            prompt,
            validate_proposal: false,
        },
    )
}
#[tauri::command]
pub(crate) fn ai_cancel(
    requests: State<'_, ai::Requests>,
    request_id: String,
) -> Result<(), String> {
    if let Some((_, cancel)) = requests
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .get(&request_id)
    {
        let _ = cancel.send(true);
    }
    Ok(())
}
