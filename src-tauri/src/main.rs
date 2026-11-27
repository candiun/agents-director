#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod library;
mod live_file;
mod skills;
mod sources;
use library::{Document, Entry, Kind, Library};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Emitter, Manager, State};

struct AppData(PathBuf);
struct RecentFiles(Mutex<Vec<String>>);

#[tauri::command]
fn update_recent_files(
    app: tauri::AppHandle,
    paths: Vec<String>,
    state: State<'_, RecentFiles>,
) -> Result<(), String> {
    let paths: Vec<_> = paths
        .into_iter()
        .filter(|path| PathBuf::from(path).is_absolute())
        .take(30)
        .collect();
    #[cfg(target_os = "macos")]
    {
        use tauri::menu::MenuItem;
        let menu = app.menu().ok_or("Application menu is unavailable")?;
        let item = menu
            .items()
            .map_err(|error| error.to_string())?
            .into_iter()
            .filter_map(|item| item.as_submenu().cloned())
            .find_map(|submenu| submenu.get("recent-files"))
            .ok_or("Recent files menu is unavailable")?;
        let submenu = item.as_submenu().ok_or("Recent files menu is invalid")?;
        while submenu
            .remove_at(0)
            .map_err(|error| error.to_string())?
            .is_some()
        {}
        for (index, path) in paths.iter().enumerate() {
            let label = path.replace('&', "&&");
            let item = MenuItem::with_id(
                &app,
                format!("recent-file-{index}"),
                label,
                true,
                None::<&str>,
            )
            .map_err(|error| error.to_string())?;
            submenu.append(&item).map_err(|error| error.to_string())?;
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    *state.0.lock().map_err(|error| error.to_string())? = paths;
    Ok(())
}

#[tauri::command]
async fn search_skills(query: String, offset: usize) -> Result<skills::SkillPage, String> {
    skills::search(&query, offset).await
}

#[tauri::command]
async fn preview_skill(slug: String) -> Result<skills::SkillDocument, String> {
    skills::preview(&slug).await
}

#[tauri::command]
async fn preview_repository(
    repository: String,
    revision: Option<String>,
) -> Result<sources::SourceDocument, String> {
    sources::preview(&repository, revision.as_deref()).await
}

#[tauri::command]
async fn read_live_file(path: PathBuf) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || live_file::read(&path))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn save_live_file(path: PathBuf, base: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || live_file::save(&path, &base, &content))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn save_live_copy(path: PathBuf, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || live_file::save_copy(&path, &content))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn inspect_export(path: PathBuf) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || match live_file::read(&path) {
        Ok(content) => Ok(Some(content)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn export_document(
    path: PathBuf,
    expected: Option<String>,
    content: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || match expected {
        Some(base) => live_file::save(&path, &base, &content),
        None => live_file::save_copy(&path, &content),
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| error.to_string())
}

async fn with_library<T: Send + 'static>(
    data: &State<'_, AppData>,
    action: impl FnOnce(&mut Library) -> Result<T, library::Error> + Send + 'static,
) -> Result<T, String> {
    let root = data.0.clone();
    tauri::async_runtime::spawn_blocking(move || action(&mut Library::open(&root)?))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn list_templates(data: State<'_, AppData>) -> Result<Vec<Entry>, String> {
    with_library(&data, |library| library.entries()).await
}

#[tauri::command]
async fn read_template(data: State<'_, AppData>, id: i64) -> Result<Document, String> {
    with_library(&data, move |library| library.read(id)).await
}

#[tauri::command]
async fn create_template(
    data: State<'_, AppData>,
    name: String,
    content: String,
    kind: Kind,
) -> Result<Document, String> {
    with_library(&data, move |library| library.create(&name, &content, kind)).await
}

#[tauri::command]
async fn delete_item(data: State<'_, AppData>, id: i64) -> Result<(), String> {
    with_library(&data, move |library| library.delete(id)).await
}

#[tauri::command]
async fn rename_template(data: State<'_, AppData>, id: i64, name: String) -> Result<Entry, String> {
    with_library(&data, move |library| library.rename(id, &name)).await
}

#[tauri::command]
async fn save_template(
    data: State<'_, AppData>,
    id: i64,
    base: String,
    content: String,
) -> Result<(), String> {
    with_library(&data, move |library| library.save(id, &base, &content)).await
}

#[tauri::command]
async fn open_library_folder(data: State<'_, AppData>) -> Result<(), String> {
    let path = data.0.join("library");
    tauri::async_runtime::spawn_blocking(move || {
        tauri_plugin_opener::open_path(path, None::<&str>).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

fn main() -> tauri::Result<()> {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            app.manage(AppData(app.path().app_data_dir()?));
            app.manage(RecentFiles(Mutex::new(Vec::new())));
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::{Menu, MenuItem, Submenu};
                let menu = Menu::default(app.handle())?;
                let open = MenuItem::with_id(app, "open-file", "Open…", true, Some("CmdOrCtrl+O"))?;
                let remote = MenuItem::with_id(
                    app,
                    "open-remote",
                    "Open Remote…",
                    true,
                    Some("Shift+Alt+O"),
                )?;
                let library = MenuItem::with_id(
                    app,
                    "open-library-folder",
                    "Open Library Folder",
                    true,
                    Some("CmdOrCtrl+Shift+L"),
                )?;
                for item in menu.items()? {
                    if let Some(submenu) = item.as_submenu()
                        && submenu.text()? == "File"
                    {
                        submenu.insert(&open, 0)?;
                        let recent =
                            Submenu::with_id(app, "recent-files", "Recently opened", true)?;
                        submenu.insert(&recent, 1)?;
                        submenu.insert(&remote, 2)?;
                        submenu.insert(&library, 3)?;
                        break;
                    }
                }
                app.set_menu(menu)?;
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            if event.id() == "open-file" {
                let _ = app.emit("open-live-file", ());
            } else if event.id() == "open-remote" {
                let _ = app.emit("open-remote-file", ());
            } else if event.id() == "open-library-folder" {
                let path = app.state::<AppData>().0.join("library");
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = tauri_plugin_opener::open_path(path, None::<&str>);
                });
            } else if let Some(index) = event
                .id()
                .as_ref()
                .strip_prefix("recent-file-")
                .and_then(|index| index.parse::<usize>().ok())
                && let Ok(paths) = app.state::<RecentFiles>().0.lock()
                && let Some(path) = paths.get(index)
            {
                let _ = app.emit("open-recent-file", path.clone());
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_templates,
            read_template,
            create_template,
            delete_item,
            rename_template,
            save_template,
            open_library_folder,
            read_live_file,
            save_live_file,
            save_live_copy,
            preview_repository,
            search_skills,
            preview_skill,
            update_recent_files,
            inspect_export,
            export_document
        ])
        .run(tauri::generate_context!())
}
