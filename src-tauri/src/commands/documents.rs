use crate::{
    AppData,
    library::{self, Document, Entry, Kind, Library, SourceMetadata},
    live_file, playground, scan, skills, sources,
};
use std::path::PathBuf;
use tauri::State;

#[tauri::command]
pub(crate) async fn open_source_url(url: String) -> Result<(), String> {
    let parsed = url::Url::parse(&url).map_err(|error| error.to_string())?;
    if parsed.scheme() != "https"
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("Only HTTPS source URLs can be opened.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        tauri_plugin_opener::open_url(url, None::<&str>).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn search_skills(
    query: String,
    offset: usize,
) -> Result<skills::SkillPage, String> {
    skills::search(&query, offset).await
}

#[tauri::command]
pub(crate) async fn popular_skills(range: String) -> Result<Vec<skills::Skill>, String> {
    skills::popular(&range).await
}

#[tauri::command]
pub(crate) async fn preview_skill(slug: String) -> Result<skills::SkillDocument, String> {
    skills::preview(&slug).await
}

#[tauri::command]
pub(crate) async fn preview_repository(
    repository: String,
    revision: Option<String>,
) -> Result<sources::SourceDocument, String> {
    sources::preview(&repository, revision.as_deref()).await
}

#[tauri::command]
pub(crate) async fn read_live_file(path: PathBuf) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || live_file::read(&path))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn reveal_live_file(path: PathBuf) -> Result<(), String> {
    if !path.is_absolute() {
        return Err("Choose an absolute file path.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        tauri_plugin_opener::reveal_item_in_dir(path).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn scan_instruction_files(path: PathBuf) -> Result<Vec<PathBuf>, String> {
    tauri::async_runtime::spawn_blocking(move || scan::scan(&path))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn import_playground_directory(
    path: PathBuf,
) -> Result<playground::Import, String> {
    tauri::async_runtime::spawn_blocking(move || playground::import_directory(&path))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn import_playground_paths(
    paths: Vec<PathBuf>,
) -> Result<playground::Import, String> {
    tauri::async_runtime::spawn_blocking(move || playground::import_paths(paths))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn refresh_playground_file(
    root: PathBuf,
    relative: PathBuf,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        playground::refresh_directory_file(&root, &relative)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn refresh_playground_source(path: PathBuf) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || playground::refresh_file(&path))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn save_live_file(
    path: PathBuf,
    base: String,
    content: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || live_file::save(&path, &base, &content))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn save_live_copy(path: PathBuf, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || live_file::save_copy(&path, &content))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn inspect_export(path: PathBuf) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || match live_file::read(&path) {
        Ok(content) => Ok(Some(content)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn export_document(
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
pub(crate) async fn list_templates(data: State<'_, AppData>) -> Result<Vec<Entry>, String> {
    with_library(&data, |library| library.entries()).await
}

#[tauri::command]
pub(crate) async fn read_template(data: State<'_, AppData>, id: i64) -> Result<Document, String> {
    with_library(&data, move |library| library.read(id)).await
}

#[tauri::command]
pub(crate) async fn create_template(
    data: State<'_, AppData>,
    name: String,
    content: String,
    kind: Kind,
    source: Option<SourceMetadata>,
) -> Result<Document, String> {
    with_library(&data, move |library| match source {
        Some(source) => library.create_with_source(&name, &content, kind, Some(source)),
        None => library.create(&name, &content, kind),
    })
    .await
}

#[tauri::command]
pub(crate) async fn delete_item(data: State<'_, AppData>, id: i64) -> Result<(), String> {
    with_library(&data, move |library| library.delete(id)).await
}

#[tauri::command]
pub(crate) async fn rename_template(
    data: State<'_, AppData>,
    id: i64,
    name: String,
) -> Result<Entry, String> {
    with_library(&data, move |library| library.rename(id, &name)).await
}

#[tauri::command]
pub(crate) async fn save_template(
    data: State<'_, AppData>,
    id: i64,
    base: String,
    content: String,
) -> Result<(), String> {
    with_library(&data, move |library| library.save(id, &base, &content)).await
}

#[tauri::command]
pub(crate) fn library_location(data: State<'_, AppData>) -> String {
    let path = data.0.join("library");
    if let Some(home) = std::env::var_os("HOME")
        && let Ok(relative) = path.strip_prefix(home)
    {
        return format!("~/{}", relative.display());
    }
    path.display().to_string()
}

#[tauri::command]
pub(crate) async fn open_library_folder(data: State<'_, AppData>) -> Result<(), String> {
    let path = data.0.join("library");
    tauri::async_runtime::spawn_blocking(move || {
        tauri_plugin_opener::open_path(path, None::<&str>).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}
