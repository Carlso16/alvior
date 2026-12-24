use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const TRAY_ID: &str = "alvior-tray";
const MENU_OPEN_ID: &str = "tray-open";
const MENU_QUIT_ID: &str = "tray-quit";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub tray_enabled: bool,
    pub shortcut_enabled: bool,
    pub shortcut: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            tray_enabled: true,
            shortcut_enabled: true,
            shortcut: "Alt+A".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct AppSettingsView {
    pub tray_enabled: bool,
    pub shortcut_enabled: bool,
    pub shortcut: String,
    pub shortcut_registered: bool,
    pub shortcut_error: Option<String>,
}

pub struct AppSettingsState {
    settings: Mutex<AppSettings>,
    shortcut_registered: AtomicBool,
    shortcut_error: Mutex<Option<String>>,
    quitting: AtomicBool,
}

impl AppSettingsState {
    pub fn new(initial: AppSettings) -> Self {
        Self {
            settings: Mutex::new(initial),
            shortcut_registered: AtomicBool::new(false),
            shortcut_error: Mutex::new(None),
            quitting: AtomicBool::new(false),
        }
    }

    pub fn current(&self) -> AppSettings {
        self.settings
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn tray_enabled(&self) -> bool {
        self.settings
            .lock()
            .map(|g| g.tray_enabled)
            .unwrap_or(true)
    }

    pub fn is_quitting(&self) -> bool {
        self.quitting.load(Ordering::SeqCst)
    }

    pub fn mark_quitting(&self) {
        self.quitting.store(true, Ordering::SeqCst);
    }

    pub fn view(&self) -> AppSettingsView {
        let s = self.current();
        let err = self.shortcut_error.lock().ok().and_then(|g| g.clone());
        AppSettingsView {
            tray_enabled: s.tray_enabled,
            shortcut_enabled: s.shortcut_enabled,
            shortcut: s.shortcut,
            shortcut_registered: self.shortcut_registered.load(Ordering::SeqCst),
            shortcut_error: err,
        }
    }
}

fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

pub fn load_settings(app: &AppHandle) -> AppSettings {
    let Ok(path) = settings_file_path(app) else {
        return AppSettings::default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return AppSettings::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

fn persist_settings(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let path = settings_file_path(app)?;
    let data = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(path, data).map_err(|e| e.to_string())
}

pub fn ensure_window_visible_fallback(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(1200));
        if let Some(win) = app.get_webview_window("main") {
            if !win.is_visible().unwrap_or(true) {
                let _ = win.show();
                let _ = win.set_focus();
            }
        }
    });
}

pub fn open_or_focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    if let Some(cfg) = app.config().app.windows.first() {
        if WebviewWindowBuilder::from_config(app, cfg)
            .and_then(|b| b.build())
            .is_ok()
        {
            ensure_window_visible_fallback(app.clone());
        }
    }
}

pub fn toggle_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let visible = win.is_visible().unwrap_or(false);
        let minimized = win.is_minimized().unwrap_or(false);
        let focused = win.is_focused().unwrap_or(false);

        if visible && !minimized && focused {
            let tray_on = app
                .try_state::<AppSettingsState>()
                .map(|s| s.tray_enabled())
                .unwrap_or(true);
            if tray_on {
                // Ask frontend to flush any active input blur before destroying WebView (Mode B).
                if win.emit("alvior:request-tray-close", ()).is_err() {
                    let _ = win.destroy();
                }
            } else {
                let _ = win.minimize();
            }
        } else {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    } else {
        open_or_focus_main_window(app);
    }
}

pub fn apply_shortcut(app: &AppHandle, enabled: bool, raw_shortcut: &str) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();

    let state = app.state::<AppSettingsState>();
    if !enabled || raw_shortcut.trim().is_empty() {
        state.shortcut_registered.store(false, Ordering::SeqCst);
        if let Ok(mut err) = state.shortcut_error.lock() {
            *err = None;
        }
        return Ok(());
    }

    let trimmed = raw_shortcut.trim();
    let parsed = Shortcut::from_str(trimmed)
        .map_err(|_| format!("Combinación no válida: {trimmed}"))?;

    match gs.on_shortcut(parsed, move |app_handle, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            toggle_main_window(app_handle);
        }
    }) {
        Ok(()) => {
            state.shortcut_registered.store(true, Ordering::SeqCst);
            if let Ok(mut err) = state.shortcut_error.lock() {
                *err = None;
            }
            Ok(())
        }
        Err(e) => {
            let msg = format!("{e}");
            state.shortcut_registered.store(false, Ordering::SeqCst);
            if let Ok(mut err) = state.shortcut_error.lock() {
                *err = Some(msg.clone());
            }
            Err(msg)
        }
    }
}

fn build_tray_menu(app: &AppHandle, open_label: &str, quit_label: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let open_item = MenuItem::with_id(app, MENU_OPEN_ID, open_label, true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT_ID, quit_label, true, None::<&str>)?;
    Menu::with_items(app, &[&open_item, &sep, &quit_item])
}

pub fn setup_tray(app: &AppHandle, visible: bool) -> tauri::Result<()> {
    let menu = build_tray_menu(app, "Abrir Alvior", "Salir")?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("Alvior")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_OPEN_ID => open_or_focus_main_window(app),
            MENU_QUIT_ID => {
                if let Some(state) = app.try_state::<AppSettingsState>() {
                    state.mark_quitting();
                }
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                open_or_focus_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let tray = builder.build(app)?;
    let _ = tray.set_visible(visible);
    Ok(())
}

#[tauri::command]
pub fn get_app_settings(state: tauri::State<'_, AppSettingsState>) -> AppSettingsView {
    state.view()
}

#[tauri::command]
pub fn save_app_settings(
    app: AppHandle,
    state: tauri::State<'_, AppSettingsState>,
    tray_enabled: bool,
    shortcut_enabled: bool,
    shortcut: String,
) -> Result<AppSettingsView, String> {
    let prev = state.current();
    let cleaned_shortcut = shortcut.trim().to_string();

    if let Err(err) = apply_shortcut(&app, shortcut_enabled, &cleaned_shortcut) {
        // Restore previous shortcut so the user isn't left broken on conflict.
        let _ = apply_shortcut(&app, prev.shortcut_enabled, &prev.shortcut);
        return Err(err);
    }

    let next = AppSettings {
        tray_enabled,
        shortcut_enabled,
        shortcut: if cleaned_shortcut.is_empty() {
            prev.shortcut
        } else {
            cleaned_shortcut
        },
    };

    if let Ok(mut guard) = state.settings.lock() {
        *guard = next.clone();
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_visible(next.tray_enabled);
    }
    persist_settings(&app, &next)?;
    Ok(state.view())
}

#[tauri::command]
pub fn pause_global_shortcut(app: AppHandle) {
    let _ = app.global_shortcut().unregister_all();
}

#[tauri::command]
pub fn resume_global_shortcut(app: AppHandle, state: tauri::State<'_, AppSettingsState>) {
    let current = state.current();
    let _ = apply_shortcut(&app, current.shortcut_enabled, &current.shortcut);
}

#[tauri::command]
pub fn sync_tray_locale(app: AppHandle, open_label: String, quit_label: String, tooltip: String) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = build_tray_menu(&app, &open_label, &quit_label) {
            let _ = tray.set_menu(Some(menu));
        }
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

#[tauri::command]
pub fn close_to_tray(app: AppHandle, state: tauri::State<'_, AppSettingsState>) {
    if let Some(win) = app.get_webview_window("main") {
        if state.tray_enabled() {
            let _ = win.destroy();
        } else {
            let _ = win.minimize();
        }
    }
}

#[tauri::command]
pub fn quit_app(app: AppHandle, state: tauri::State<'_, AppSettingsState>) {
    state.mark_quitting();
    app.exit(0);
}
