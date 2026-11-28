#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod chatgpt;
mod commands;
mod library;
mod live_file;
mod menu;
mod scan;
mod skills;
mod sources;

use std::path::PathBuf;
use tauri::Manager;

struct AppData(PathBuf);

fn main() -> tauri::Result<()> {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            app.manage(AppData(app.path().app_data_dir()?));
            app.manage(menu::RecentFiles::default());
            app.manage(ai::Requests::default());
            app.manage(commands::ai::ChatgptLogin::default());
            app.manage(commands::ai::ChatgptSignout::default());
            menu::configure(app)?;
            Ok(())
        })
        .on_menu_event(menu::handle_event)
        .invoke_handler(tauri::generate_handler![
            commands::ai::ai_providers,
            commands::ai::ai_save_provider,
            commands::ai::ai_delete_provider,
            commands::ai::ai_models,
            commands::ai::ai_prompts,
            commands::ai::ai_save_prompt,
            commands::ai::ai_start,
            commands::ai::ai_cancel,
            commands::ai::chatgpt_sign_in,
            commands::ai::chatgpt_sign_out,
            commands::ai::chatgpt_models,
            commands::documents::open_source_url,
            commands::documents::list_templates,
            commands::documents::read_template,
            commands::documents::create_template,
            commands::documents::delete_item,
            commands::documents::rename_template,
            commands::documents::save_template,
            commands::documents::open_library_folder,
            commands::documents::read_live_file,
            commands::documents::scan_instruction_files,
            commands::documents::save_live_file,
            commands::documents::save_live_copy,
            commands::documents::preview_repository,
            commands::documents::search_skills,
            commands::documents::popular_skills,
            commands::documents::preview_skill,
            menu::update_recent_files,
            commands::documents::inspect_export,
            commands::documents::export_document
        ])
        .run(tauri::generate_context!())
}
