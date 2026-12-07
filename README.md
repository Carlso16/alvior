<div align="center">

# Alvior

<p>
  <img src="src-tauri/icons/128x128@2x.png" alt="Alvior dark theme logo" width="116" height="116" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="src-tauri/icons/app-icon-light.png" alt="Alvior light theme logo" width="116" height="116" />
</p>

> *"Organize yourself better for the things that truly matter."*

</div>

**Alvior** is an open-source, 100% offline desktop app for organizing and tracking time on your projects and duties — built with a strong focus on speed, clarity, and staying lightweight (**< 80 MB RAM** idle, **~2.2 MB** Windows installer, zero telemetry, zero remote dependencies).

---

## Screenshots

### Workspace, Task Sorting & Interactive Checklists
![Alvior Workspace, Task Sorting and Checklists](docs/screenshots/workspace.png)

### Gantt Timeline
![Alvior Gantt Timeline](docs/screenshots/gantt.png)

### Weekly Time-Log View
![Alvior Weekly Time-Log View](docs/screenshots/week.png)

### Time & Progress Analytics
![Alvior Analytics](docs/screenshots/analytics.png)

### Custom Color Picker for Folders & Projects
![Alvior Custom Color Picker](docs/screenshots/color-picker.png)

---

## Features

- **Folders, Projects & Drag-and-Drop Reordering:** Create, rename, color-code, and organize projects inside collapsible folders. Drag both **folders and projects** freely in the sidebar to reorder them or move projects across folders (persisted in SQLite), with independent sidebar scrolling and duplicate-name protection within each folder/root scope.
- **20 Presets + Full Custom Color Picker:** Style every project and folder with 20 curated color presets or open the built-in **HSV / RGB / HEX color picker** with live preview.
- **Fast Task Management & Sorting:** Tasks organized into collapsible status groups (`In Progress`, `Pending`, `Done` — remembering collapsed sections across sessions) with one-click status cycling, 6 visual priority levels (`None` to `Urgent`), assignees, dynamic due-date countdown pills, and persistent **sorting by Priority (default), Time remaining, or Time spent** in ascending or descending order.
- **Descriptions & Visual Checklists:** Combine free-form task notes with native **interactive checklists** directly inside the task drawer — check off items, edit text inline, track progress with a live completion bar, and see `done/total` progress badges directly in the task list.
- **Persistent Timer & Time Tracking:** Start or stop the timer from any task row or the detail drawer (only 1 active timer at a time, persisted in SQLite across restarts with zero DB polling), plus manual hours & minutes logging with collapsible history.
- **Attachments with Built-in Preview:** Attach local files (stored safely in `appDataDir/files/<task_id>/`), preview **images**, **PDFs**, **TXT**, and **Markdown** files inside the app, save copies anywhere, or open with your default system app.
- **Comments & People:** Clean comment threads per task and simple person management (`"Yo"` as the protected primary user, preserving history via `ON DELETE SET NULL`).
- **My Tasks & Tabbed SQL Analytics (Overview, Gantt & Week):** Cross-project *My Tasks* view and a full-width *Analytics* workspace with 3 dedicated tabs sharing a color-coded folder/project tree selector:
  - **Overview:** SQLite `GROUP BY` charts for hours by project, hours by person, tasks by status, and top tasks with date-range presets.
  - **Gantt Diagram:** Active tasks split into collapsible *In Progress* and *Pending* timelines (`Start date` → `Due date`, with automatic fallback to creation date), `2 weeks / 1 month / 3 months` zoom, today marker, quick jump pills, and a collapsible *No due date* section to schedule tasks in one click.
  - **Weekly View:** Full-width 7-day Monday–Sunday grid showing daily totals, proportional day bars, and individual time-log cards (keeping multiple sessions of the same task separate with their own descriptions). Edit duration/date/description, delete entries with confirmation, drag cards across days to reschedule them, or click any card to open its task drawer in place.
- **Bilingual UI (ES / EN), Light/Dark Theme & Adaptive Icons:** Switch instantly between **Spanish** and **English** or toggle **light / dark** mode from the pinned sidebar footer — Alvior automatically adapts its sidebar, titlebar, window, and shortcut icons to match the active theme without restarting.
- **Keyboard Shortcuts & Native Desktop Feel:** Delete tasks, folders, or projects with `Delete` / `Backspace` (always with confirmation), dismiss panels safely with `Esc`, clean full-width layout with flicker-free maximized startup, and no browser right-click menus or form autofill popups.
- **Consistent ZIP Backup & Restore:** Export a single portable `.zip` containing a consistent SQLite snapshot (`VACUUM INTO`) plus all attachments, and restore it safely at any time.
- **Built for Performance:** Tauri 2 (Rust + native WebView2), vanilla ES modules (no heavy frontend framework), strict offline CSP, and automatic list virtualization above 200 tasks.

---

## Installation

### Option 1: Windows Installer (recommended)
Download and run the latest installer from the [Releases](https://github.com/Carlso16/alvior/releases) page (or build it locally):
- `Alvior_1.0.0_x64-setup.exe` (~2.2 MB, NSIS installer)
- `Alvior_1.0.0_x64_en-US.msi` (~3.0 MB, MSI installer)

> **Requirement:** Windows 10/11 with Microsoft Edge WebView2 Runtime (preinstalled on Windows 11 and updated Windows 10 systems).
>
> **Windows SmartScreen notice:** Because Alvior is a free, independent open-source project distributed without a paid code-signing certificate, Windows Defender SmartScreen may display an *"Unknown publisher"* warning the first time you run the installer. You can verify the installer integrity against the `SHA-256` checksums published in each GitHub Release, or build directly from source below.

### Option 2: Build from Source

#### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://rustup.rs/) (`rustc` and `cargo`)
- [Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (Windows)

#### Clone & Run in Development
```powershell
git clone https://github.com/Carlso16/alvior.git
cd alvior
npm.cmd install
npm.cmd run tauri dev
```
*(On PowerShell with restricted script execution policy, use `npm.cmd` instead of `npm`.)*

#### Build Release Installers
```powershell
npm.cmd run tauri build
```
Compiled installers are generated in:
- `src-tauri/target/release/bundle/nsis/`
- `src-tauri/target/release/bundle/msi/`

---

## How to Use

1. **Organize your workspace:** Click the folder or **`+`** icon next to *Projects* to create folders and projects, pick a preset or custom HSV/RGB/HEX color, and drag folders or projects in the sidebar to reorder and group them.
2. **Capture, sort, and prioritize tasks:** Type a task title in the top bar and press `Enter`. Sort tasks by **Priority**, **Time remaining**, or **Time spent**, click the left circle to cycle status, click the clock icon to start/stop the timer, or press `Delete` / `Backspace` to remove the selected task, folder, or project (with confirmation).
3. **Track checklists, details, files, and time:** Inside the task drawer, edit description notes and add visual checklist items you can check off or edit inline; log hours/minutes manually or toggle the persistent timer; attach files (with instant preview for images, PDF, `.txt`, and `.md`); and leave comments (`Ctrl+Enter` to send).
4. **Review progress & schedules:** Open **My tasks** to focus on everything assigned to you across projects, or **Analytics** to switch between **Overview** (hours & status charts), **Gantt** (timeline for *In Progress* and *Pending* tasks), and **Week** (7-day breakdown of individual time logs where you can edit, delete, or drag logs across days).
5. **Customize & back up:** Use the bottom sidebar bar to manage **People**, export/restore a full `.zip` **Backup** (`alvior.db` + `files/`), switch language (**ES / EN**), or toggle **Theme**.

---

## Privacy & Offline Guarantee

Alvior is **100% local-first and offline**:
- Zero accounts, zero cloud servers, zero analytics, zero telemetry, and zero external network requests.
- Enforces a strict offline Content Security Policy (`default-src 'self'`).
- All your projects, tasks, time entries, and attachments stay exclusively on your device under `%APPDATA%\io.github.carlso16.alvior\`.

---

## Tech Stack

- **Desktop Runtime:** [Tauri 2](https://v2.tauri.app/) (Rust + system WebView2)
- **Frontend:** Vanilla JavaScript (ES Modules) + CSS + [Vite](https://vite.dev/) bundler
- **Database:** Local SQLite (`tauri-plugin-sql`) with versioned migrations
- **Native Plugins:** `tauri-plugin-fs`, `tauri-plugin-dialog`, `tauri-plugin-opener`, and `zip` crate in Rust

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 CRF.  
Third-party open-source licenses and notices are listed in [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt).
