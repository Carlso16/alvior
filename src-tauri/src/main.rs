#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    {
        // Avoid blank or frozen WebKitGTK windows on Linux systems with NVIDIA or hybrid GPUs
        // unless the user explicitly configured WEBKIT_DISABLE_DMABUF_RENDERER.
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none()
            && (std::path::Path::new("/proc/driver/nvidia/version").exists()
                || std::path::Path::new("/dev/nvidia0").exists())
        {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }

    alvior_lib::run()
}
