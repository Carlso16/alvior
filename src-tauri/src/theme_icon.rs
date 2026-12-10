#[cfg(target_os = "windows")]
use std::fs;
#[cfg(target_os = "windows")]
use std::path::PathBuf;
#[cfg(target_os = "windows")]
use tauri::{AppHandle, Manager, Window};
#[cfg(not(target_os = "windows"))]
use tauri::{AppHandle, Window};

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

#[cfg(target_os = "windows")]
static SHORTCUT_SYNC_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[tauri::command]
pub fn set_window_theme_icon(app: AppHandle, window: Window, theme: String) -> Result<(), String> {
    let is_light = theme == "light";

    #[cfg(not(target_os = "windows"))]
    {
        let _ = &app;
        let png_bytes = if is_light {
            ICON_LIGHT_PNG
        } else {
            ICON_DARK_PNG
        };
        let icon = tauri::image::Image::from_bytes(png_bytes).map_err(|e| e.to_string())?;
        // On Wayland, runtime window icon changes may be unsupported; ignore gracefully.
        let _ = window.set_icon(icon);
    }

    #[cfg(target_os = "windows")]
    {
        let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let (ico_path, ico_updated) =
            ensure_theme_ico(&app_data_dir, is_light).map_err(|e| e.to_string())?;
        let ico_path_str = ico_path.to_string_lossy().to_string();

        // Actualiza los iconos de ventana y clase en el hilo principal de UI:
        // - GCLP_HICON / GCLP_HICONSM (clase de ventana)
        // - WM_SETICON ICON_BIG / ICON_SMALL / ICON_SMALL2 (barra de tareas, Alt+Tab, titulo)
        // - PKEY_AppUserModel_RelaunchIconResource en IPropertyStore de la ventana (Windows 11)
        if let Ok(raw_hwnd) = window.hwnd() {
            let hwnd_raw = raw_hwnd.0 as isize;
            let ico_for_ui = ico_path_str.clone();
            let _ = window.run_on_main_thread(move || {
                let _ = apply_win32_window_icons(hwnd_raw, &ico_for_ui);
                let _ = apply_window_relaunch_icon(hwnd_raw, &ico_for_ui);
            });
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
    use windows::Win32::Graphics::Gdi::{RedrawWindow, RDW_FRAME, RDW_INVALIDATE, RDW_UPDATENOW};
    use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
    use windows::Win32::UI::WindowsAndMessaging::{
        DestroyIcon, GetSystemMetrics, LoadImageW, SendMessageW, SetClassLongPtrW, GCLP_HICON,
        GCLP_HICONSM, HICON, ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_LOADFROMFILE, SM_CXICON,
        SM_CXSMICON, SM_CYICON, SM_CYSMICON, WM_SETICON,
    };

    let ico_wide = to_wide_null(ico_path_str);
    let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);

    unsafe {
        let dpi = GetDpiForWindow(hwnd);
        let (cx_big, cy_big, cx_sm, cy_sm) = if dpi > 0 {
            (
                GetSystemMetricsForDpi(SM_CXICON, dpi).max(32),
                GetSystemMetricsForDpi(SM_CYICON, dpi).max(32),
                GetSystemMetricsForDpi(SM_CXSMICON, dpi).max(16),
                GetSystemMetricsForDpi(SM_CYSMICON, dpi).max(16),
            )
        } else {
            (
                GetSystemMetrics(SM_CXICON).max(32),
                GetSystemMetrics(SM_CYICON).max(32),
                GetSystemMetrics(SM_CXSMICON).max(16),
                GetSystemMetrics(SM_CYSMICON).max(16),
            )
        };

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

        SetClassLongPtrW(hwnd, GCLP_HICON, new_big);
        SetClassLongPtrW(hwnd, GCLP_HICONSM, new_sm);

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

        let _ = RedrawWindow(
            Some(hwnd),
            None,
            None,
            RDW_FRAME | RDW_INVALIDATE | RDW_UPDATENOW,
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
fn apply_window_relaunch_icon(hwnd_raw: isize, ico_path_str: &str) -> windows::core::Result<()> {
    use windows::core::GUID;
    use windows::Win32::Foundation::{HWND, PROPERTYKEY};
    use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
    use windows::Win32::UI::Shell::PropertiesSystem::{
        IPropertyStore, SHGetPropertyStoreForWindow,
    };

    // PKEY_AppUserModel_RelaunchIconResource = {9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3}, 4
    const PKEY_RELAUNCH_ICON_RESOURCE: PROPERTYKEY = PROPERTYKEY {
        fmtid: GUID::from_u128(0x9F4C2855_9F79_4B39_A8D0_E1D42DE1D5F3),
        pid: 4,
    };

    let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
    let icon_res = format!("{},0", ico_path_str);

    unsafe {
        let store: IPropertyStore = SHGetPropertyStoreForWindow(hwnd)?;
        let pv = PROPVARIANT::from(icon_res.as_str());
        store.SetValue(&PKEY_RELAUNCH_ICON_RESOURCE, &pv)?;
        store.Commit()?;
    }

    Ok(())
}

#[cfg(target_os = "windows")]
fn ensure_theme_ico(app_data_dir: &PathBuf, is_light: bool) -> std::io::Result<(PathBuf, bool)> {
    let icons_dir = app_data_dir.join("icons");
    fs::create_dir_all(&icons_dir)?;
    let (filename, bytes) = if is_light {
        ("alvior-light.ico", ICON_LIGHT_ICO)
    } else {
        ("alvior-dark.ico", ICON_DARK_ICO)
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
fn is_alvior_lnk(lnk_path: &PathBuf) -> bool {
    use windows::core::{Interface, PCWSTR};
    use windows::Win32::System::Com::{
        CoCreateInstance, IPersistFile, CLSCTX_INPROC_SERVER, STGM_READ,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink, SLGP_RAWPATH};

    if lnk_path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.eq_ignore_ascii_case("Alvior.lnk"))
        .unwrap_or(false)
    {
        return true;
    }

    let lnk_wide = to_wide_null(&lnk_path.to_string_lossy());
    unsafe {
        let Ok(link) = CoCreateInstance::<_, IShellLinkW>(&ShellLink, None, CLSCTX_INPROC_SERVER)
        else {
            return false;
        };
        let Ok(persist) = link.cast::<IPersistFile>() else {
            return false;
        };
        if persist.Load(PCWSTR(lnk_wide.as_ptr()), STGM_READ).is_err() {
            return false;
        }
        let mut target_buf = [0u16; 520];
        if link
            .GetPath(&mut target_buf, std::ptr::null_mut(), SLGP_RAWPATH.0 as u32)
            .is_err()
        {
            return false;
        }
        let end = target_buf
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(target_buf.len());
        let target = String::from_utf16_lossy(&target_buf[..end]).to_ascii_lowercase();
        target.ends_with("\\alvior.exe") || target == "alvior.exe"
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
        SHChangeNotify, FOLDERID_CommonPrograms, FOLDERID_Desktop, FOLDERID_Programs,
        FOLDERID_PublicDesktop, FOLDERID_RoamingAppData, SHCNE_UPDATEDIR, SHCNF_FLUSHNOWAIT,
        SHCNF_PATHW,
    };

    let _guard = SHORTCUT_SYNC_LOCK.lock().map_err(|e| e.to_string())?;

    let mut candidates: Vec<(PathBuf, Option<PathBuf>)> = Vec::new();
    if let Some(desktop) = known_folder_path(&FOLDERID_Desktop) {
        candidates.push((desktop.join("Alvior.lnk"), None));
    }
    if let Some(pub_desktop) = known_folder_path(&FOLDERID_PublicDesktop) {
        candidates.push((pub_desktop.join("Alvior.lnk"), None));
    }

    let programs_dir = known_folder_path(&FOLDERID_Programs);
    if let Some(ref programs) = programs_dir {
        candidates.push((programs.join("Alvior.lnk"), Some(programs.clone())));
        candidates.push((
            programs.join("Alvior").join("Alvior.lnk"),
            Some(programs.clone()),
        ));
    }

    let common_programs_dir = known_folder_path(&FOLDERID_CommonPrograms);
    if let Some(ref common_programs) = common_programs_dir {
        candidates.push((
            common_programs.join("Alvior.lnk"),
            Some(common_programs.clone()),
        ));
        candidates.push((
            common_programs.join("Alvior").join("Alvior.lnk"),
            Some(common_programs.clone()),
        ));
    }

    // Accesos directos anclados a la barra de tareas de Windows 10/11
    let taskbar_pinned_dir = known_folder_path(&FOLDERID_RoamingAppData).map(|roaming| {
        roaming
            .join("Microsoft")
            .join("Internet Explorer")
            .join("Quick Launch")
            .join("User Pinned")
            .join("TaskBar")
    });

    let com_hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    let need_uninit = com_hr.is_ok();

    if let Some(ref tb_dir) = taskbar_pinned_dir {
        if let Ok(entries) = fs::read_dir(tb_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                let is_lnk = p
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("lnk"))
                    .unwrap_or(false);
                if is_lnk && p.is_file() && is_alvior_lnk(&p) {
                    candidates.push((p, Some(tb_dir.clone())));
                }
            }
        }
    }

    let existing: Vec<(PathBuf, Option<PathBuf>)> = candidates
        .into_iter()
        .filter(|(p, _)| p.is_file())
        .collect();

    let mut dirs_to_notify: Vec<PathBuf> = Vec::new();
    for (lnk, notify_dir) in existing {
        if let Ok(changed) = update_lnk_icon(&lnk, &ico_path_str, ico_updated) {
            if changed {
                if let Some(dir) = notify_dir {
                    if !dirs_to_notify.contains(&dir) {
                        dirs_to_notify.push(dir);
                    }
                }
            }
        }
    }

    for dir in dirs_to_notify {
        let dir_wide = to_wide_null(&dir.to_string_lossy());
        unsafe {
            SHChangeNotify(
                SHCNE_UPDATEDIR,
                SHCNF_PATHW | SHCNF_FLUSHNOWAIT,
                Some(dir_wide.as_ptr() as *const _),
                None,
            );
        }
    }

    if need_uninit {
        unsafe { CoUninitialize() };
    }

    Ok(())
}
