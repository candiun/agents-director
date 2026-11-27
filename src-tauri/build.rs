fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "list_templates",
            "read_template",
            "create_template",
            "delete_item",
            "rename_template",
            "save_template",
            "open_library_folder",
            "read_live_file",
            "save_live_file",
            "save_live_copy",
            "preview_repository",
            "search_skills",
            "preview_skill",
            "update_recent_files",
            "inspect_export",
            "export_document",
        ]),
    ))
    .expect("failed to build Tauri application");
}
