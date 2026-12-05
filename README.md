<div align="center">

# Taskflow

<img src="src-tauri/icons/128x128@2x.png" alt="Taskflow logo" width="128" height="128" />

> *"Organize yourself better for the things that truly matter."*

</div>

**Taskflow** is an open-source, 100% offline desktop app for organizing and tracking time on your projects, duties, and tasks — built with a strong focus on speed, clarity, and staying lightweight (**< 80 MB RAM** idle, **~2 MB** Windows installer, zero telemetry, zero remote dependencies).

---

## Screenshots

### Workspace & Task Drawer
![Taskflow Workspace and Task Drawer](docs/screenshots/workspace.png)

### Time & Progress Analytics
![Taskflow Analytics](docs/screenshots/analytics.png)

---

## Features

- **Folders & Projects:** Create, rename, color-code, and group projects inside collapsible folders with smooth drag-and-drop.
- **Fast Task Management:** Tasks grouped by status (`Pending`, `In Progress`, `Done`) with one-click status cycling, 6 visual priority levels (`None` to `Urgent`), assignees, and dynamic due-date countdown pills.
- **Persistent Timer & Time Tracking:** Start or stop the timer directly from any task row or the detail drawer (only 1 active timer at a time, persisted in SQLite across restarts with zero DB polling), plus manual hours & minutes logging with collapsible history.
- **Attachments with Built-in Preview:** Attach local files (stored safely in `appDataDir/files/<task_id>/`), preview **images**, **PDFs**, **TXT**, and **Markdown** files inside the app, save copies anywhere, or open with your default system app.
- **Comments & People:** Clean comment threads per task and simple person management (`"Yo"` as the protected primary user, preserving history via `ON DELETE SET NULL`).
- **My Tasks & SQL Analytics:** Cross-project *My Tasks* view and an *Analytics* dashboard powered by SQLite `GROUP BY` queries with a color-coded folder/project tree selector and date-range presets.
- **Consistent ZIP Backup & Restore:** Export a single portable `.zip` containing a consistent SQLite snapshot (`VACUUM INTO`) plus all attachments, and restore it safely at any time.
- **Built for Performance:** Tauri 2 (Rust + native WebView2), vanilla ES modules (no heavy frontend framework), strict offline CSP, automatic light/dark theme, and automatic list virtualization above 200 tasks.

---

## Installation

### Option 1: Windows Installer (recommended)
Download and run the latest installer from the [Releases](https://github.com/Carlso16/taskflow/releases) page (or build it locally):
- `Taskflow_0.1.0_x64-setup.exe` (~2.1 MB, NSIS installer)
- `Taskflow_0.1.0_x64_en-US.msi` (~2.9 MB, MSI installer)

> **Requirement:** Windows 10/11 with Microsoft Edge WebView2 Runtime (preinstalled on Windows 11 and updated Windows 10 systems).

### Option 2: Build from Source

#### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://rustup.rs/) (`rustc` and `cargo`)
- [Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (Windows)

#### Clone & Run in Development
```powershell
git clone https://github.com/Carlso16/taskflow.git
cd taskflow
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

1. **Organize your workspace:** Click **`+`** next to *Proyectos* to create a project or folder, choose a color, and drag projects into or out of folders freely.
2. **Capture and prioritize tasks:** Type a task title in the top bar and press `Enter`. Click the circle on the left to cycle its status, click the clock icon to start/stop its timer immediately, or click the row to open the side drawer.
3. **Track details, files, and time:** Inside the task drawer, set priority, assignee, due date, and description; log hours/minutes manually or toggle the persistent timer; attach files (with instant preview for images, PDF, `.txt`, and `.md`); and leave comments (`Ctrl+Enter` to send).
4. **Review progress:** Open **Mis tareas** to focus on everything assigned to you across projects, or **Análisis** to inspect hours by project, person, status, and top tasks filtered by folder/project tree and date range.
5. **Back up your data:** Click **Backup** at the bottom of the sidebar to export a full `.zip` snapshot (`taskflow.db` + `files/`) or restore one at any time.

---

## Tech Stack

- **Desktop Runtime:** [Tauri 2](https://v2.tauri.app/) (Rust + system WebView2)
- **Frontend:** Vanilla JavaScript (ES Modules) + CSS + [Vite](https://vite.dev/) bundler
- **Database:** Local SQLite (`tauri-plugin-sql`) with versioned migrations
- **Native Plugins:** `tauri-plugin-fs`, `tauri-plugin-dialog`, `tauri-plugin-opener`, and `zip` crate in Rust

---

## License

Open source — feel free to use, modify, and share.
