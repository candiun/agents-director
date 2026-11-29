use crate::AppData;
use std::{path::PathBuf, sync::Mutex};
use tauri::{Emitter, Manager, State};

#[derive(Default)]
pub(crate) struct RecentFiles(pub(crate) Mutex<Vec<String>>);

#[tauri::command]
pub(crate) fn update_recent_files(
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

pub(crate) fn configure(app: &mut tauri::App<tauri::Wry>) -> tauri::Result<()> {
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    #[cfg(target_os = "macos")]
    {
        use tauri::menu::{Menu, MenuItem, Submenu};
        let menu = Menu::default(app.handle())?;
        if let Some(application) = menu
            .items()?
            .first()
            .and_then(|item| item.as_submenu().cloned())
        {
            application.remove_at(0)?;
            let about =
                MenuItem::with_id(app, "about-agents-director", "About", true, None::<&str>)?;
            application.insert(&about, 0)?;
            let settings =
                MenuItem::with_id(app, "ai-settings", "Settings…", true, Some("CmdOrCtrl+,"))?;
            application.insert(&settings, 1)?;
        }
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
                let recent = Submenu::with_id(app, "recent-files", "Recently opened", true)?;
                submenu.insert(&recent, 1)?;
                submenu.insert(&remote, 2)?;
                submenu.insert(&library, 3)?;
                break;
            }
        }
        for item in menu.items()? {
            if let Some(submenu) = item.as_submenu()
                && submenu.text()? == "Help"
            {
                for (id, label) in [
                    ("show-onboarding", "Show Onboarding…"),
                    ("getting-started", "Getting Started…"),
                    ("sample-workspace", "Explore Sample Documents…"),
                    ("keyboard-shortcuts", "Keyboard Shortcuts…"),
                ] {
                    submenu.append(&MenuItem::with_id(app, id, label, true, None::<&str>)?)?;
                }
                break;
            }
        }
        app.set_menu(menu)?;
    }
    Ok(())
}

pub(crate) fn handle_event(app: &tauri::AppHandle, event: tauri::menu::MenuEvent) {
    if event.id() == "about-agents-director" {
        let _ = app.emit("open-about", ());
    } else if [
        "show-onboarding",
        "getting-started",
        "sample-workspace",
        "keyboard-shortcuts",
    ]
    .iter()
    .any(|id| event.id() == *id)
    {
        let _ = app.emit("onboarding-menu", event.id().as_ref());
    } else if event.id() == "ai-settings" {
        let _ = app.emit("open-ai-settings", "providers");
    } else if event.id() == "open-file" {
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
}
