import { invoke } from "@tauri-apps/api/core";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import logoUrl from "../assets/logo.png";
import { closeDb, vacuumInto } from "../db/client.js";
import {
  addFolder,
  addProject,
  addUser,
  editFolder,
  editProject,
  moveProject,
  openActiveTimerTask,
  reloadAfterRestore,
  removeFolder,
  removeProject,
  removeUser,
  selectProject,
  setView,
  stopActiveTimer,
  store,
  toggleFolderCollapsed,
} from "../state/store.js";
import { esc, fmtElapsed, today } from "../utils/format.js";
import { icons } from "../utils/icons.js";
import { openBackupModal, openConfirmModal, openFolderModal, openProjectModal, openUsersModal } from "./modals.js";

function toggleTheme() {
  const root = document.documentElement;
  const isDark =
    getComputedStyle(root).colorScheme === "dark" ||
    (matchMedia("(prefers-color-scheme: dark)").matches && root.dataset.theme !== "light");
  root.dataset.theme = isDark ? "light" : "dark";
}

let suppressNextClick = false;

function renderProjectNav(p) {
  const active = store.view === "project" && store.activeProjectId === p.id;
  return `
    <div class="nav project-nav ${active ? "on" : ""}" data-project-id="${p.id}">
      <i class="dot" style="background:${esc(p.color)}"></i>
      <span class="nav-label">${esc(p.name)}</span>
      <button class="nav-act" data-edit-project="${p.id}" title="Editar proyecto">${icons.edit}</button>
      <button class="nav-act" data-del-project="${p.id}" title="Eliminar proyecto">${icons.close}</button>
    </div>
  `;
}

function renderFolderBlock(folder) {
  const items = store.projects.filter((p) => p.folder_id === folder.id);
  const collapsed = store.collapsedFolders.has(folder.id);

  return `
    <div class="folder-block ${collapsed ? "is-collapsed" : ""}" data-folder-drop="${folder.id}">
      <div class="nav folder-row" data-toggle-folder="${folder.id}">
        <span class="folder-chev">${icons.chevron}</span>
        <span class="folder-ic" style="color:${esc(folder.color || "#64748b")}">${icons.folder}</span>
        <span class="nav-label">${esc(folder.name)}</span>
        <span class="folder-count">${items.length}</span>
        <button class="nav-act" data-add-in-folder="${folder.id}" title="Nuevo proyecto en esta carpeta">${icons.plus}</button>
        <button class="nav-act" data-edit-folder="${folder.id}" title="Renombrar carpeta">${icons.edit}</button>
        <button class="nav-act" data-del-folder="${folder.id}" title="Eliminar carpeta">${icons.close}</button>
      </div>
      ${
        collapsed
          ? ""
          : `<div class="folder-children">
              ${
                items.length > 0
                  ? items.map(renderProjectNav).join("")
                  : `<span class="folder-empty">Arrastra proyectos aquí</span>`
              }
            </div>`
      }
    </div>
  `;
}

export function renderSidebar() {
  const el = document.getElementById("sb");
  const rootProjects = store.projects.filter((p) => !p.folder_id);

  el.innerHTML = `
    <div class="brand">
      <img class="brand-mark" src="${logoUrl}" alt="" width="24" height="24" />
      <span>Taskflow</span>
    </div>
    <div class="nav ${store.view === "mine" ? "on" : ""}" data-view="mine">
      ${icons.user}<span class="nav-label">Mis tareas</span>
    </div>
    <div class="nav ${store.view === "stats" ? "on" : ""}" data-view="stats">
      ${icons.chart}<span class="nav-label">Análisis</span>
    </div>
    <div class="sb-section" data-root-drop>
      <h4>Proyectos</h4>
      <div class="sb-section-acts">
        <button id="btn-new-folder" class="sb-add" title="Nueva carpeta">${icons.folderPlus}</button>
        <button id="btn-new-project" class="sb-add" title="Nuevo proyecto">${icons.plus}</button>
      </div>
    </div>
    ${store.folders.map(renderFolderBlock).join("")}
    <div class="root-projects" data-root-drop>
      ${rootProjects.map(renderProjectNav).join("")}
      <div class="root-drop-hint">Soltar aquí para sacar de la carpeta</div>
    </div>
    <div class="tools">
      ${
        store.activeTimer
          ? `<div class="timer-pill">
              <button type="button" id="sb-timer-open" class="timer-pill-main" title="${esc(store.activeTimer.task_title)}">
                ${icons.clock}
                <span class="timer-pill-title">${esc(store.activeTimer.task_title)}</span>
                <span class="timer-pill-time" data-timer-elapsed>${fmtElapsed(store.activeTimer.started_at)}</span>
              </button>
              <button type="button" id="sb-timer-stop" class="timer-pill-stop" title="Parar timer">${icons.stop}</button>
            </div>`
          : ""
      }
      <div class="tools-row">
        <button type="button" id="btn-users" title="Gestionar personas">${icons.users}<span>Personas</span></button>
        <button type="button" id="btn-backup" title="Copia de seguridad">${icons.archive}<span>Backup</span></button>
        <button type="button" id="btn-theme" title="Cambiar tema">${icons.theme}</button>
      </div>
    </div>
  `;

  el.querySelectorAll("[data-view]").forEach((nav) => {
    nav.addEventListener("click", () => setView(nav.dataset.view));
  });

  el.querySelectorAll("[data-toggle-folder]").forEach((row) => {
    row.addEventListener("click", () => toggleFolderCollapsed(Number(row.dataset.toggleFolder)));
  });

  el.querySelectorAll("[data-add-in-folder]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const folderId = Number(btn.dataset.addInFolder);
      openProjectModal({
        title: "Nuevo proyecto",
        initialFolderId: folderId,
        folders: store.folders,
        onSave: ({ name, color, folderId: fid }) => addProject(name, color, fid),
      });
    });
  });

  el.querySelectorAll("[data-edit-folder]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = Number(btn.dataset.editFolder);
      const folder = store.folders.find((f) => f.id === id);
      if (!folder) return;
      openFolderModal({
        title: "Editar carpeta",
        initialName: folder.name,
        initialColor: folder.color || "#64748b",
        onSave: (data) => editFolder(id, data),
      });
    });
  });

  el.querySelectorAll("[data-del-folder]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = Number(btn.dataset.delFolder);
      const folder = store.folders.find((f) => f.id === id);
      if (!folder) return;
      openConfirmModal({
        title: "Eliminar carpeta",
        message: `Se eliminará la carpeta "${folder.name}". Sus proyectos se conservarán fuera de la carpeta.`,
        onConfirm: () => removeFolder(id),
      });
    });
  });

  el.querySelectorAll("[data-project-id]").forEach((nav) => {
    const projectId = Number(nav.dataset.projectId);
    const project = store.projects.find((p) => p.id === projectId);

    nav.addEventListener("click", () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      selectProject(projectId);
    });

    nav.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let ghost = null;
      let currentZone = null;
      let targetFolderId = undefined;

      const clearHighlight = () => {
        if (currentZone) {
          currentZone.classList.remove("drop-target");
          currentZone = null;
        }
      };

      const onMove = (ev) => {
        if (!dragging) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
          dragging = true;
          nav.classList.add("is-dragging");
          document.body.classList.add("is-project-dragging");
          if (project?.folder_id) document.body.classList.add("is-from-folder");
          ghost = document.createElement("div");
          ghost.className = "drag-ghost";
          ghost.innerHTML = `<i class="dot" style="background:${esc(project?.color || "var(--ac)")}"></i><span>${esc(project?.name || "")}</span>`;
          document.body.appendChild(ghost);
        }

        ghost.style.transform = `translate3d(${ev.clientX + 12}px, ${ev.clientY + 12}px, 0)`;

        const hit = document.elementFromPoint(ev.clientX, ev.clientY);
        const folderZone = hit?.closest("[data-folder-drop]");
        const rootZone = !folderZone ? hit?.closest("[data-root-drop]") : null;
        const nextZone = folderZone || rootZone || null;

        if (nextZone !== currentZone) {
          clearHighlight();
          if (nextZone) {
            nextZone.classList.add("drop-target");
            currentZone = nextZone;
          }
        }

        if (folderZone) {
          targetFolderId = Number(folderZone.dataset.folderDrop);
        } else if (rootZone) {
          targetFolderId = null;
        } else {
          targetFolderId = undefined;
        }
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        nav.classList.remove("is-dragging");
        document.body.classList.remove("is-project-dragging", "is-from-folder");
        clearHighlight();
        if (ghost) {
          ghost.remove();
          ghost = null;
        }
      };

      const onCancel = () => cleanup();

      const onUp = async () => {
        const wasDragging = dragging;
        const destFolder = targetFolderId;
        cleanup();
        if (wasDragging) {
          suppressNextClick = true;
          window.setTimeout(() => {
            suppressNextClick = false;
          }, 0);
          if (destFolder !== undefined) {
            await moveProject(projectId, destFolder);
          }
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  });

  el.querySelectorAll("[data-edit-project]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = Number(btn.dataset.editProject);
      const project = store.projects.find((p) => p.id === id);
      if (!project) return;
      openProjectModal({
        title: "Editar proyecto",
        initialName: project.name,
        initialColor: project.color,
        initialFolderId: project.folder_id,
        folders: store.folders,
        onSave: (data) => editProject(id, data),
      });
    });
  });

  el.querySelectorAll("[data-del-project]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = Number(btn.dataset.delProject);
      const project = store.projects.find((p) => p.id === id);
      if (!project) return;
      openConfirmModal({
        title: "Eliminar proyecto",
        message: `Se eliminará "${project.name}" y todas sus tareas.`,
        onConfirm: () => removeProject(id),
      });
    });
  });

  el.querySelector("#btn-new-folder").addEventListener("click", () => {
    openFolderModal({
      title: "Nueva carpeta",
      onSave: ({ name, color }) => addFolder(name, color),
    });
  });

  el.querySelector("#btn-new-project").addEventListener("click", () => {
    openProjectModal({
      title: "Nuevo proyecto",
      folders: store.folders,
      onSave: ({ name, color, folderId }) => addProject(name, color, folderId),
    });
  });

  el.querySelector("#btn-theme").addEventListener("click", toggleTheme);

  el.querySelector("#btn-users").addEventListener("click", () => {
    openUsersModal({
      getUsers: () => store.users,
      onAdd: (name) => addUser(name),
      onDelete: (id) => removeUser(id),
    });
  });

  el.querySelector("#btn-backup").addEventListener("click", () => {
    openBackupModal({
      onExport: async () => {
        const zipPath = await save({
          defaultPath: `taskflow-backup-${today()}.zip`,
          filters: [{ name: "ZIP", extensions: ["zip"] }],
        });
        if (!zipPath) return null;
        const tempDbPath = await invoke("prepare_backup_temp_path");
        await vacuumInto(tempDbPath);
        const count = await invoke("export_backup", { zipPath, tempDbPath });
        return `Copia exportada (${count} ${count === 1 ? "adjunto" : "adjuntos"}).`;
      },
      onImport: async () => {
        const zipPath = await open({
          multiple: false,
          filters: [{ name: "ZIP", extensions: ["zip"] }],
        });
        if (!zipPath || Array.isArray(zipPath)) return null;
        const confirmed = await ask(
          "Restaurar esta copia reemplazará tus proyectos, tareas, tiempos y archivos adjuntos actuales. ¿Quieres continuar?",
          { title: "Restaurar copia de seguridad", kind: "warning" }
        );
        if (!confirmed) return null;
        await closeDb();
        try {
          const count = await invoke("import_backup", { zipPath });
          await reloadAfterRestore();
          return `Copia restaurada (${count} ${count === 1 ? "adjunto" : "adjuntos"}).`;
        } catch (err) {
          await reloadAfterRestore().catch(() => {});
          throw err;
        }
      },
    });
  });

  const timerOpenBtn = el.querySelector("#sb-timer-open");
  if (timerOpenBtn) {
    timerOpenBtn.addEventListener("click", () => openActiveTimerTask());
  }
  const timerStopBtn = el.querySelector("#sb-timer-stop");
  if (timerStopBtn) {
    timerStopBtn.addEventListener("click", () => stopActiveTimer());
  }
}
