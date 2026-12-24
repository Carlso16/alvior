mod app_settings;
mod backup;
mod projects;
mod theme_icon;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            app_settings::open_or_focus_main_window(app);
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle();
            let initial = app_settings::load_settings(handle);
            let tray_enabled = initial.tray_enabled;
            let shortcut_enabled = initial.shortcut_enabled;
            let shortcut = initial.shortcut.clone();

            app.manage(app_settings::AppSettingsState::new(initial));
            let _ = app_settings::setup_tray(handle, tray_enabled);
            let _ = app_settings::apply_shortcut(handle, shortcut_enabled, &shortcut);
            app_settings::ensure_window_visible_fallback(handle.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            theme_icon::set_window_theme_icon,
            projects::duplicate_project,
            backup::prepare_backup_temp_path,
            backup::export_backup,
            backup::import_backup,
            app_settings::get_app_settings,
            app_settings::save_app_settings,
            app_settings::pause_global_shortcut,
            app_settings::resume_global_shortcut,
            app_settings::sync_tray_locale,
            app_settings::close_to_tray,
            app_settings::quit_app
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::ExitRequested { api, .. } = event {
            if let Some(state) = app_handle.try_state::<app_settings::AppSettingsState>() {
                if !state.is_quitting() && state.tray_enabled() {
                    api.prevent_exit();
                }
            }
        }
    });
}
