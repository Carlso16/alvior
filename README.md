<div align="center">

# Alvior

<p>
  <img src="src-tauri/icons/128x128@2x.png" alt="Alvior dark theme logo" width="116" height="116" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="src-tauri/icons/app-icon-light.png" alt="Alvior light theme logo" width="116" height="116" />
</p>

> *"Organize yourself better for the things that truly matter."*

</div>

**Alvior** is an open-source, 100% offline desktop app for Windows and Linux to organize and track effective time on your projects and duties — built with a strong focus on speed, clarity, and staying lightweight (**< 80 MB RAM** active, **~10 MB RAM** idle in tray, **~2.2 MB** Windows installer, zero telemetry, zero remote dependencies).

---

## Screenshots

### Workspace, Multi-line Checklists & Effective Time Tracking
![Alvior Workspace, Checklists and Effective Time](docs/screenshots/workspace.png)

### Gantt Timeline
![Alvior Gantt Timeline](docs/screenshots/gantt.png)

### Weekly Effective Time View
![Alvior Weekly Effective Time View](docs/screenshots/week.png)

### Effective Time & Progress Analytics
![Alvior Analytics](docs/screenshots/analytics.png)

### Unified Settings & Global Shortcut
![Alvior Unified Settings and Global Shortcut](docs/screenshots/settings.png)

### Custom Color Picker for Folders & Projects
![Alvior Custom Color Picker](docs/screenshots/color-picker.png)

---

## Features

- **Folders, Projects & Drag-and-Drop Reordering:** Create, rename, color-code, and organize projects inside collapsible folders. Drag both **folders and projects** freely in the sidebar to reorder them or move projects across folders (persisted in SQLite), with independent sidebar scrolling and duplicate-name protection within each folder/root scope.
- **20 Presets + Full Custom Color Picker:** Style every project and folder with 20 curated color presets or open the built-in **HSV / RGB / HEX color picker** with live preview.
- **Fast Task Management & Sorting:** Tasks organized into collapsible status groups (`In Progress`, `Pending`, `Done` — remembering collapsed sections across sessions) with one-click status cycling, 6 visual priority levels (`None` to `Urgent`), assignees, dynamic due-date countdown pills, and persistent **sorting by Priority (default), Time remaining, or Time spent** in ascending or descending order.
- **Descriptions & Multi-line Visual Checklists:** Combine free-form task notes with native **interactive checklists** directly inside the task drawer — check off items, edit long multi-line items inline with auto-sizing rows, track progress with a live completion bar, and see `done/total` progress badges directly in the task list.
- **Persistent Timer, Effective Time & Efficiency Tracking:** Start or stop the timer from any task row or the detail drawer (only 1 active timer at a time, persisted in SQLite across restarts with zero DB polling). Log hours & minutes manually with a collapsible **Unproductive time ⇄ Efficiency %** bidirectional calculator (available both when logging and when editing any entry), and count strictly **effective time** across all statistics.
- **Attachments with Built-in Preview:** Attach local files (stored safely in `appDataDir/files/<task_id>/`), preview **images**, **PDFs**, **TXT**, and **Markdown** files inside the app, save copies anywhere, or open with your default system app.
- **Comments & People:** Clean comment threads per task and simple person management (`"Yo"` as the protected primary user, preserving history via `ON DELETE SET NULL`).
- **My Tasks & Tabbed SQL Analytics (Overview, Gantt & Week):** Cross-project *My Tasks* view and a full-width *Analytics* workspace with 3 dedicated tabs sharing a color-coded folder/project tree selector:
  - **Overview:** SQLite `GROUP BY` charts for effective hours by project, hours by person, tasks by status, and top tasks with date-range presets.
  - **Gantt Diagram:** Active tasks split into collapsible *In Progress* and *Pending* timelines (`Start date` → `Due date`, with automatic fallback to creation date), `2 weeks / 1 month / 3 months` zoom, today marker, quick jump pills, and a collapsible *No due date* section to schedule tasks in one click.
  - **Weekly View:** Full-width 7-day Monday–Sunday grid showing effective daily totals, proportional day bars, and individual time-log cards (with efficiency `%` badges whenever unproductive time was deducted). Edit duration/efficiency/date/description, delete entries with confirmation, drag cards across days to reschedule them, or click any card to open its task drawer in place.
- **Global Shortcut, Ultralight Tray Mode & Unified Settings:** Toggle Alvior from anywhere with a customizable global shortcut (default `Alt+A`), optionally keep an ultralightweight tray host (~10 MB idle RAM by unloading the WebView on close while preserving single-instance focus), and access **People**, **Backup**, **Theme**, **Language (ES / EN)**, and **Global shortcut** from the floating **Settings** menu in the sidebar footer. Alvior automatically adapts its sidebar, titlebar, window, and shortcut icons to match the active theme without restarting.
- **Keyboard Shortcuts & Native Desktop Feel:** Delete tasks, folders, or projects with `Delete` / `Backspace` (always with confirmation), dismiss panels safely with `Esc`, clean full-width layout with flicker-free maximized startup, and no browser right-click menus or form autofill popups.
- **Consistent ZIP Backup & Restore:** Export a single portable `.zip` containing a consistent SQLite snapshot (`VACUUM INTO`) plus all attachments, and restore it safely at any time.
- **Built for Performance:** Tauri 2 (Rust + native WebView2), vanilla ES modules (no heavy frontend framework), strict offline CSP, and automatic list virtualization above 200 tasks.

---

## Installation

### Option 1: Prebuilt Installers (Windows & Linux)
Download the latest package for your OS from the [Releases](https://github.com/Carlso16/alvior/releases) page:

**Windows (x64):**
- `Alvior_1.1.0_x64-setup.exe` (~2.2 MB, NSIS installer — recommended)
- `Alvior_1.1.0_x64_en-US.msi` (~3.0 MB, MSI installer)

**Linux (x64):**
- `Alvior_1.1.0_amd64.deb` — Debian / Ubuntu / Linux Mint / Pop!_OS *(recommended: `sudo apt install ./Alvior_1.1.0_amd64.deb`)*
- `Alvior-1.1.0-1.x86_64.rpm` — Fedora / RHEL / openSUSE *(`sudo dnf install ./Alvior-1.1.0-1.x86_64.rpm`)*
- `Alvior_1.1.0_amd64.AppImage` — Portable package for most distributions *(`chmod +x Alvior_1.1.0_amd64.AppImage && ./Alvior_1.1.0_amd64.AppImage`)*

> **Windows requirements & SmartScreen notice:** Windows 10/11 with Microsoft Edge WebView2 Runtime (preinstalled on Windows 11 and updated Windows 10). Because Alvior is a free, independent open-source project distributed without a paid code-signing certificate, Windows Defender SmartScreen may display an *"Unknown publisher"* warning on first run. Verify the `SHA-256` checksum published in each Release or build from source below.
>
> **Linux requirements:** `webkit2gtk-4.1` and GTK 3 (installed automatically when using `apt` / `dnf` with the `.deb` or `.rpm` packages). Alvior automatically guards against WebKitGTK DMA-BUF blank windows on NVIDIA/hybrid Linux GPUs. On Wayland sessions, the dock/taskbar icon follows the `.desktop` entry rather than switching dynamically with the in-app theme.

### Option 2: Build from Source

#### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://rustup.rs/) (`rustc` and `cargo`)
- **Windows:** [Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
- **Linux (Debian / Ubuntu):**
  ```bash
  sudo apt update && sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
  ```
- **Linux (Fedora):**
  ```bash
  sudo dnf install -y webkit2gtk4.1-devel openssl-devel curl wget file libappindicator-gtk3-devel librsvg2-devel patchelf @development-tools
  ```
- **Linux (Arch):**
  ```bash
  sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg patchelf
  ```

#### Clone & Run in Development
```bash
git clone https://github.com/Carlso16/alvior.git
cd alvior
npm install
npm run tauri dev
```
*(On Windows PowerShell with restricted script execution policy, use `npm.cmd` instead of `npm`.)*

#### Build Release Installers
```bash
npm run tauri build
```
Compiled packages are generated under `src-tauri/target/release/bundle/`:
- **Windows:** `nsis/` (`.exe`) and `msi/` (`.msi`)
- **Linux:** `deb/` (`.deb`), `rpm/` (`.rpm`), and `appimage/` (`.AppImage`)

---

## How to Use

1. **Organize your workspace:** Click the folder or **`+`** icon next to *Projects* to create folders and projects, pick a preset or custom HSV/RGB/HEX color, and drag folders or projects in the sidebar to reorder and group them.
2. **Capture, sort, and prioritize tasks:** Type a task title in the top bar and press `Enter`. Sort tasks by **Priority**, **Time remaining**, or **Time spent**, click the left circle to cycle status, click the clock icon to start/stop the timer, or press `Delete` / `Backspace` to remove the selected task, folder, or project (with confirmation).
3. **Track checklists, details, files, and effective time:** Inside the task drawer, edit description notes and add visual checklist items you can check off or edit inline; log hours/minutes manually (expand *Adjust efficiency* whenever you want to deduct unproductive minutes or set an efficiency %) or toggle the persistent timer; attach files (with instant preview for images, PDF, `.txt`, and `.md`); and leave comments (`Ctrl+Enter` to send).
4. **Review progress & schedules:** Open **My tasks** to focus on everything assigned to you across projects, or **Analytics** to switch between **Overview** (effective hours & status charts), **Gantt** (timeline for *In Progress* and *Pending* tasks), and **Week** (7-day breakdown of individual time logs where you can edit duration/efficiency/date/description, delete, or drag logs across days).
5. **Customize, summon & back up:** Open the **Settings** gear menu in the sidebar footer to manage **People**, export/restore a full `.zip` **Backup** (`alvior.db` + `files/`), switch language (**ES / EN**), toggle **Theme**, or configure the **Global shortcut** and background tray behavior.

---

## Privacy & Offline Guarantee

Alvior is **100% local-first and offline**:
- Zero accounts, zero cloud servers, zero analytics, zero telemetry, and zero external network requests.
- Enforces a strict offline Content Security Policy (`default-src 'self'`).
- All your projects, tasks, time entries, and attachments stay exclusively on your device:
  - **Windows:** `%APPDATA%\io.github.carlso16.alvior\`
  - **Linux:** `~/.config/io.github.carlso16.alvior/` (database) and `~/.local/share/io.github.carlso16.alvior/files/` (attachments)

---

## Tech Stack

- **Desktop Runtime:** [Tauri 2](https://v2.tauri.app/) (Rust + native WebView2 on Windows / WebKitGTK on Linux)
- **Frontend:** Vanilla JavaScript (ES Modules) + CSS + [Vite](https://vite.dev/) bundler
- **Database:** Local SQLite (`tauri-plugin-sql`) with versioned migrations
- **Native Plugins:** `tauri-plugin-fs`, `tauri-plugin-dialog`, `tauri-plugin-opener`, `tauri-plugin-global-shortcut`, `tauri-plugin-single-instance`, and `zip` crate in Rust

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 CRF.  
Third-party open-source licenses and notices are listed in [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt).
