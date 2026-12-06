use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, Window};

#[cfg(not(target_os = "windows"))]
const ICON_DARK_PNG: &[u8] = include_bytes!("../icons/128x128.png");
#[cfg(not(target_os = "windows"))]
const ICON_LIGHT_PNG: &[u8] = include_bytes!("../icons/128x128-light.png");

#[cfg(target_os = "windows")]
const ICON_DARK_ICO: &[u8] = include_bytes!("../icons/icon.ico");
#[cfg(target_os = "windows")]
const ICON_LIGHT_ICO: &[u8] = include_bytes!("../icons/icon-light.ico");

#[cfg(target_os = "windows")]
static ACTIVE_HICONS: std::sync::Mutex<(isize, isize)> = std::sync::Mutex::new((0, 0));

#[tauri::command]
pub fn set_window_theme_icon(app: AppHandle, window: Window, theme: String) -> Result<(), String> {
    let is_light = theme == "light";

    #[cfg(not(target_os = "windows"))]
    {
        let png_bytes = if is_light {
            ICON_LIGHT_PNG
        } else {
            ICON_DARK_PNG
        };
        let icon = tauri::image::Image::from_bytes(png_bytes).map_err(|e| e.to_string())?;
        window.set_icon(icon).map_err(|e| e.to_string())?;
    }

    #[cfg(target_os = "windows")]
    {
        let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let (ico_path, ico_updated) =
            ensure_theme_ico(&app_data_dir, is_light).map_err(|e| e.to_string())?;
        let ico_path_str = ico_path.to_string_lossy().to_string();

        // Actualiza tanto ICON_BIG (barra de tareas y Alt+Tab) como ICON_SMALL (barra de titulo).
        // Nota: tauri::Window::set_icon en Windows solo llama a set_window_icon (ICON_SMALL).
        if let Ok(raw_hwnd) = window.hwnd() {
            apply_win32_window_icons(raw_hwnd.0 as isize, &ico_path_str)?;
        }

        std::thread::spawn(move || {
            let _ = sync_windows_shortcuts(ico_path_str, ico_updated);
        });
    }

    Ok(())
}

#[cfg(target_os = "windows")]
fn apply_win32_window_icons(hwnd_raw: isize, ico_path_str: &str) -> Result<(), String> {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        DestroyIcon, GetSystemMetrics, LoadImageW, SendMessageW, HICON, ICON_BIG, ICON_SMALL,
        IMAGE_ICON, LR_LOADFROMFILE, SM_CXICON, SM_CXSMICON, SM_CYICON, SM_CYSMICON, WM_SETICON,
    };

    let ico_wide = to_wide_null(ico_path_str);
    let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);

    unsafe {
        let cx_big = GetSystemMetrics(SM_CXICON).max(32);
        let cy_big = GetSystemMetrics(SM_CYICON).max(32);
        let cx_sm = GetSystemMetrics(SM_CXSMICON).max(16);
        let cy_sm = GetSystemMetrics(SM_CYSMICON).max(16);

        let big_handle = LoadImageW(
            None,
            PCWSTR(ico_wide.as_ptr()),
            IMAGE_ICON,
            cx_big,
            cy_big,
            LR_LOADFROMFILE,
        )
        .map_err(|e| e.to_string())?;

        let sm_handle = LoadImageW(
            None,
            PCWSTR(ico_wide.as_ptr()),
            IMAGE_ICON,
            cx_sm,
            cy_sm,
            LR_LOADFROMFILE,
        )
        .map_err(|e| {
            let _ = DestroyIcon(HICON(big_handle.0));
            e.to_string()
        })?;

        let new_big = big_handle.0 as isize;
        let new_sm = sm_handle.0 as isize;

        SendMessageW(
            hwnd,
            WM_SETICON,
            Some(WPARAM(ICON_BIG as usize)),
            Some(LPARAM(new_big)),
        );
        SendMessageW(
            hwnd,
            WM_SETICON,
            Some(WPARAM(ICON_SMALL as usize)),
            Some(LPARAM(new_sm)),
        );

        if let Ok(mut prev) = ACTIVE_HICONS.lock() {
            let (old_big, old_sm) = *prev;
            *prev = (new_big, new_sm);
            if old_big != 0 {
                let _ = DestroyIcon(HICON(old_big as *mut core::ffi::c_void));
            }
            if old_sm != 0 {
                let _ = DestroyIcon(HICON(old_sm as *mut core::ffi::c_void));
            }
        }
    }

    Ok(())
}

#[cfg(target_os = "windows")]
fn ensure_theme_ico(app_data_dir: &PathBuf, is_light: bool) -> std::io::Result<(PathBuf, bool)> {
    let icons_dir = app_data_dir.join("icons");
    fs::create_dir_all(&icons_dir)?;
    let (filename, bytes) = if is_light {
        ("taskflow-light.ico", ICON_LIGHT_ICO)
    } else {
        ("taskflow-dark.ico", ICON_DARK_ICO)
    };
    let ico_path = icons_dir.join(filename);
    let needs_write = fs::read(&ico_path).ok().as_deref() != Some(bytes);
    if needs_write {
        fs::write(&ico_path, bytes)?;
    }
    Ok((ico_path, needs_write))
}

#[cfg(target_os = "windows")]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(target_os = "windows")]
fn known_folder_path(folder_id: &windows::core::GUID) -> Option<PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{SHGetKnownFolderPath, KF_FLAG_DEFAULT};

    unsafe {
        let raw = SHGetKnownFolderPath(folder_id, KF_FLAG_DEFAULT, None).ok()?;
        let path_str = raw.to_string().ok();
        CoTaskMemFree(Some(raw.0 as *const _));
        path_str.map(PathBuf::from)
    }
}

#[cfg(target_os = "windows")]
fn update_lnk_icon(
    lnk_path: &PathBuf,
    ico_path_str: &str,
    force_notify: bool,
) -> windows::core::Result<bool> {
    use windows::core::{Interface, PCWSTR};
    use windows::Win32::System::Com::{
        CoCreateInstance, IPersistFile, CLSCTX_INPROC_SERVER, STGM_READWRITE,
    };
    use windows::Win32::UI::Shell::{
        IShellLinkW, SHChangeNotify, ShellLink, SHCNE_UPDATEITEM, SHCNF_FLUSHNOWAIT, SHCNF_PATHW,
    };

    let lnk_str = lnk_path.to_string_lossy();
    let lnk_wide = to_wide_null(&lnk_str);
    let ico_wide = to_wide_null(ico_path_str);

    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let persist: IPersistFile = link.cast()?;
        persist.Load(PCWSTR(lnk_wide.as_ptr()), STGM_READWRITE)?;

        let mut cur_buf = [0u16; 520];
        let mut cur_idx: i32 = 0;
        let already_matches = link.GetIconLocation(&mut cur_buf, &mut cur_idx).is_ok() && {
            let end = cur_buf.iter().position(|&c| c == 0).unwrap_or(cur_buf.len());
            let cur_str = String::from_utf16_lossy(&cur_buf[..end]);
            cur_idx == 0 && cur_str.eq_ignore_ascii_case(ico_path_str)
        };

        if already_matches && !force_notify {
            return Ok(false);
        }

        if !already_matches {
            link.SetIconLocation(PCWSTR(ico_wide.as_ptr()), 0)?;
            persist.Save(PCWSTR(lnk_wide.as_ptr()), true)?;
        }

        SHChangeNotify(
            SHCNE_UPDATEITEM,
            SHCNF_PATHW | SHCNF_FLUSHNOWAIT,
            Some(lnk_wide.as_ptr() as *const _),
            None,
        );
    }

    Ok(true)
}

#[cfg(target_os = "windows")]
fn sync_windows_shortcuts(ico_path_str: String, ico_updated: bool) -> Result<(), String> {
    use windows::Win32::System::Com::{
        CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        SHChangeNotify, FOLDERID_Desktop, FOLDERID_Programs, FOLDERID_PublicDesktop,
        SHCNE_UPDATEDIR, SHCNF_FLUSHNOWAIT, SHCNF_PATHW,
    };

    let mut candidates: Vec<(PathBuf, bool)> = Vec::new();
    if let Some(desktop) = known_folder_path(&FOLDERID_Desktop) {
        candidates.push((desktop.join("Taskflow.lnk"), false));
    }
    let programs_dir = known_folder_path(&FOLDERID_Programs);
    if let Some(ref programs) = programs_dir {
        candidates.push((programs.join("Taskflow.lnk"), true));
        candidates.push((programs.join("Taskflow").join("Taskflow.lnk"), true));
    }
    if let Some(pub_desktop) = known_folder_path(&FOLDERID_PublicDesktop) {
        candidates.push((pub_desktop.join("Taskflow.lnk"), false));
    }

    let existing: Vec<(PathBuf, bool)> = candidates
        .into_iter()
        .filter(|(p, _)| p.is_file())
        .collect();
    if existing.is_empty() {
        return Ok(());
    }

    let com_hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    let need_uninit = com_hr.is_ok();

    let mut programs_changed = false;
    for (lnk, is_programs) in existing {
        if let Ok(changed) = update_lnk_icon(&lnk, &ico_path_str, ico_updated) {
            if changed && is_programs {
                programs_changed = true;
            }
        }
    }

    if programs_changed {
        if let Some(programs) = programs_dir {
            let dir_wide = to_wide_null(&programs.to_string_lossy());
            unsafe {
                SHChangeNotify(
                    SHCNE_UPDATEDIR,
                    SHCNF_PATHW | SHCNF_FLUSHNOWAIT,
                    Some(dir_wide.as_ptr() as *const _),
                    None,
                );
            }
        }
    }

    if need_uninit {
        unsafe { CoUninitialize() };
    }

    Ok(())
}
