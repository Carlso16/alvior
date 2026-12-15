mod backup;
mod projects;
mod theme_icon;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            theme_icon::set_window_theme_icon,
            projects::duplicate_project,
            backup::prepare_backup_temp_path,
            backup::export_backup,
            backup::import_backup
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
