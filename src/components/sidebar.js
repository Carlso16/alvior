import { invoke } from "@tauri-apps/api/core";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { version as appVersion } from "../../package.json";
import { closeDb, vacuumInto } from "../db/client.js";
import { getLang, t, toggleLang } from "../i18n/index.js";
import {
  addFolder,
  addProject,
  addUser,
  editFolder,
  editProject,
  openActiveTimerTask,
  placeProject,
  reloadAfterRestore,
  removeFolder,
  removeProject,
  removeUser,
  reorderFolder,
  selectFolder,
  selectProject,
  setView,
  stopActiveTimer,
  store,
  toggleFolderCollapsed,
} from "../state/store.js";
import { esc, fmtElapsed, today } from "../utils/format.js";
import { icons } from "../utils/icons.js";
import { getEffectiveTheme, getBrandLogoUrl, toggleTheme } from "../utils/theme.js";
import { showToast } from "../utils/toast.js";
import {
  openBackupModal,
  openConfirmModal,
  openFolderModal,
  openProjectModal,
  openShortcutModal,
  openUsersModal,
} from "./modals.js";

let suppressNextClick = false;
let settingsPopoverOpen = false;
let appSettingsCache = {
  tray_enabled: true,
  shortcut_enabled: true,
  shortcut: "Alt+A",
  shortcut_registered: true,
  shortcut_error: null,
};
let appSettingsLoaded = false;

export function syncTrayLocale() {
  invoke("sync_tray_locale", {
    openLabel: t("tray.open"),
    quitLabel: t("tray.quit"),
    tooltip: "Alvior",
  }).catch(() => {});
}

async function refreshAppSettings() {
  try {
    const data = await invoke("get_app_settings");
    if (data && typeof data === "object") {
      appSettingsCache = data;
      appSettingsLoaded = true;
      if (settingsPopoverOpen) renderSettingsPopover();
    }
  } catch {
    // Ignore outside Tauri runtime
  }
}

export function isSettingsPopoverOpen() {
  return settingsPopoverOpen;
}

export function closeSettingsPopover() {
  if (!settingsPopoverOpen) return;
  settingsPopoverOpen = false;
  document.getElementById("settings-popover")?.remove();
  const btn = document.getElementById("btn-settings");
  if (btn) {
    btn.classList.remove("is-open");
    btn.setAttribute("aria-expanded", "false");
  }
}

function handleOpenUsers() {
  closeSettingsPopover();
  openUsersModal({
    getUsers: () => store.users,
    onAdd: (name) => addUser(name),
    onDelete: (id) => removeUser(id),
  });
}

function handleOpenBackup() {
  closeSettingsPopover();
  openBackupModal({
    onExport: async () => {
      const zipPath = await save({
        defaultPath: `alvior-backup-${today()}.zip`,
        filters: [{ name: "ZIP", extensions: ["zip"] }],
      });
      if (!zipPath) return null;
      const tempDbPath = await invoke("prepare_backup_temp_path");
      await vacuumInto(tempDbPath);
      const count = await invoke("export_backup", { zipPath, tempDbPath });
      return count === 1 ? t("modal.backupExportedOne") : t("modal.backupExportedMany", { n: count });
    },
    onImport: async () => {
      const zipPath = await open({
        multiple: false,
        filters: [{ name: "ZIP", extensions: ["zip"] }],
      });
      if (!zipPath || Array.isArray(zipPath)) return null;
      const confirmed = await ask(t("modal.backupConfirmMsg"), {
        title: t("modal.backupConfirmTitle"),
        kind: "warning",
      });
      if (!confirmed) return null;
      await closeDb();
      try {
        const count = await invoke("import_backup", { zipPath });
        await reloadAfterRestore();
        return count === 1 ? t("modal.backupRestoredOne") : t("modal.backupRestoredMany", { n: count });
      } catch (err) {
        await reloadAfterRestore().catch(() => {});
        throw err;
      }
    },
  });
}

async function handleOpenShortcut() {
  closeSettingsPopover();
  await refreshAppSettings();
  openShortcutModal({
    settings: appSettingsCache,
    onPauseShortcut: () => {
      invoke("pause_global_shortcut").catch(() => {});
    },
    onResumeShortcut: () => {
      invoke("resume_global_shortcut").catch(() => {});
    },
    onSave: async ({ tray_enabled, shortcut_enabled, shortcut }) => {
      const updated = await invoke("save_app_settings", {
        trayEnabled: tray_enabled,
        shortcutEnabled: shortcut_enabled,
        shortcut,
      });
      appSettingsCache = updated;
      appSettingsLoaded = true;
      showToast(t("shortcut.savedToast"));
    },
  });
}

function positionSettingsPopover(pop) {
  const btn = document.getElementById("btn-settings");
  if (!btn || !pop) return;
  const rect = btn.getBoundingClientRect();
  const popWidth = 268;
  const left = Math.max(10, Math.min(rect.left, window.innerWidth - popWidth - 12));
  const bottom = Math.max(12, window.innerHeight - rect.top + 8);
  pop.style.left = `${left}px`;
  pop.style.bottom = `${bottom}px`;
}

function renderSettingsPopover() {
  let pop = document.getElementById("settings-popover");
  if (!settingsPopoverOpen) {
    pop?.remove();
    return;
  }
  if (!pop) {
    pop = document.createElement("div");
    pop.id = "settings-popover";
    pop.className = "settings-popover";
    pop.setAttribute("role", "menu");
    pop.setAttribute("aria-label", t("nav.settings"));
    document.body.appendChild(pop);
  }

  const themeLabel = getEffectiveTheme() === "dark" ? t("settings.themeDark") : t("settings.themeLight");
  const langLabel = getLang() === "es" ? "Español" : "English";
  const shortcutHint = appSettingsCache.shortcut_enabled
    ? appSettingsCache.shortcut || "Alt+A"
    : t("settings.shortcutOff");

  pop.innerHTML = `
    <div class="sp-group">
      <div class="sp-heading">${t("settings.groupWorkspace")}</div>
      <button type="button" class="sp-item" role="menuitem" data-sp-act="users">
        <span class="sp-ic">${icons.users}</span>
        <span class="sp-label">${t("nav.people")}</span>
      </button>
      <button type="button" class="sp-item" role="menuitem" data-sp-act="backup">
        <span class="sp-ic">${icons.archive}</span>
        <span class="sp-label">${t("nav.backupTitle")}</span>
      </button>
    </div>

    <div class="sp-group">
      <div class="sp-heading">${t("settings.groupPreferences")}</div>
      <button type="button" class="sp-item" role="menuitem" data-sp-act="theme">
        <span class="sp-ic">${icons.theme}</span>
        <span class="sp-label">${t("nav.theme")}</span>
        <span class="sp-meta">${esc(themeLabel)}</span>
      </button>
      <button type="button" class="sp-item" role="menuitem" data-sp-act="lang">
        <span class="sp-ic">${icons.globe}</span>
        <span class="sp-label">${t("settings.language")}</span>
        <span class="sp-meta">${esc(langLabel)}</span>
      </button>
      <button type="button" class="sp-item" role="menuitem" data-sp-act="shortcut">
        <span class="sp-ic">${icons.keyboard}</span>
        <span class="sp-label">${t("settings.shortcut")}</span>
        <span class="sp-meta ${appSettingsCache.shortcut_enabled ? "is-key" : ""}">${esc(shortcutHint)}</span>
      </button>
    </div>

    <div class="sp-sep" role="separator"></div>

    <div class="sp-group">
      <button type="button" class="sp-item is-quit" role="menuitem" data-sp-act="quit">
        <span class="sp-ic">${icons.power}</span>
        <span class="sp-label">${t("settings.quit")}</span>
      </button>
    </div>
  `;

  positionSettingsPopover(pop);

  pop.querySelector('[data-sp-act="users"]')?.addEventListener("click", handleOpenUsers);
  pop.querySelector('[data-sp-act="backup"]')?.addEventListener("click", handleOpenBackup);
  pop.querySelector('[data-sp-act="theme"]')?.addEventListener("click", () => {
    toggleTheme();
    renderSettingsPopover();
  });
  pop.querySelector('[data-sp-act="lang"]')?.addEventListener("click", () => {
    toggleLang();
    syncTrayLocale();
  });
  pop.querySelector('[data-sp-act="shortcut"]')?.addEventListener("click", handleOpenShortcut);
  pop.querySelector('[data-sp-act="quit"]')?.addEventListener("click", () => {
    closeSettingsPopover();
    invoke("quit_app").catch(() => {});
  });
}

function toggleSettingsPopover() {
  if (settingsPopoverOpen) {
    closeSettingsPopover();
    return;
  }
  settingsPopoverOpen = true;
  const btn = document.getElementById("btn-settings");
  if (btn) {
    btn.classList.add("is-open");
    btn.setAttribute("aria-expanded", "true");
  }
  renderSettingsPopover();
  refreshAppSettings();
}

document.addEventListener(
  "pointerdown",
  (e) => {
    if (!settingsPopoverOpen) return;
    const target = e.target;
    if (
      target instanceof Element &&
      (target.closest("#settings-popover") || target.closest("#btn-settings"))
    ) {
      return;
    }
    closeSettingsPopover();
  },
  true
);

window.addEventListener("resize", () => {
  if (settingsPopoverOpen) {
    positionSettingsPopover(document.getElementById("settings-popover"));
  }
});

function projectCopyName(project) {
  const base = t("nav.projectCopyName", { name: project.name });
  const taken = new Set(store.projects
    .filter((p) => p.folder_id === project.folder_id)
    .map((p) => p.name.trim().toLocaleLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLocaleLowerCase()); n++) name = `${base} (${n})`;
  return name;
}

function renderProjectNav(p) {
  const active = store.view === "project" && store.activeProjectId === p.id;
  return `
    <div class="nav project-nav ${active ? "on" : ""}" data-project-id="${p.id}" role="button" tabindex="0" ${active ? 'aria-current="page"' : ""}>
      <i class="dot" style="background:${esc(p.color)}"></i>
      <span class="nav-label">${esc(p.name)}</span>
      <button type="button" class="nav-act" data-edit-project="${p.id}" title="${t("nav.editProject")}" aria-label="${t("nav.editProject")} ${esc(p.name)}">${icons.edit}</button>
      <button type="button" class="nav-act" data-copy-project="${p.id}" title="${t("nav.copyProject")}" aria-label="${t("nav.copyProject")} ${esc(p.name)}">${icons.copy}</button>
      <button type="button" class="nav-act" data-del-project="${p.id}" title="${t("nav.deleteProject")}" aria-label="${t("nav.deleteProject")} ${esc(p.name)}">${icons.close}</button>
    </div>
  `;
}

function renderFolderBlock(folder) {
  const items = store.projects.filter((p) => p.folder_id === folder.id);
  const collapsed = store.collapsedFolders.has(folder.id);
  const active = store.view === "folder" && store.activeFolderId === folder.id;
  const focused = !active && store.focusedFolderId === folder.id;
  const toggleLabel = collapsed ? t("nav.expandFolder") : t("nav.collapseFolder");

  return `
    <div class="folder-block ${collapsed ? "is-collapsed" : ""}" data-folder-drop="${folder.id}">
      <div class="nav folder-row ${active ? "on" : ""} ${focused ? "is-focused" : ""}" data-folder-id="${folder.id}" role="button" tabindex="0" ${active ? 'aria-current="page"' : ""}>
        <button type="button" class="folder-chev-btn" data-toggle-folder-collapse="${folder.id}" aria-expanded="${!collapsed}" title="${toggleLabel}" aria-label="${toggleLabel} ${esc(folder.name)}">
          <span class="folder-chev">${icons.chevron}</span>
        </button>
        <span class="folder-ic" style="color:${esc(folder.color || "var(--mu)")}">${icons.folder}</span>
        <span class="nav-label">${esc(folder.name)}</span>
        <span class="folder-count">${items.length}</span>
        <button type="button" class="nav-act" data-add-in-folder="${folder.id}" title="${t("nav.newProjectInFolder")}" aria-label="${t("nav.newProjectInFolder")} ${esc(folder.name)}">${icons.plus}</button>
        <button type="button" class="nav-act" data-edit-folder="${folder.id}" title="${t("nav.editFolder")}" aria-label="${t("nav.editFolder")} ${esc(folder.name)}">${icons.edit}</button>
        <button type="button" class="nav-act" data-del-folder="${folder.id}" title="${t("nav.deleteFolder")}" aria-label="${t("nav.deleteFolder")} ${esc(folder.name)}">${icons.close}</button>
      </div>
      ${
        collapsed
          ? ""
          : `<div class="folder-children">
              ${
                items.length > 0
                  ? items.map(renderProjectNav).join("")
                  : `<span class="folder-empty">${t("nav.dragProjectsHere")}</span>`
              }
            </div>`
      }
    </div>
  `;
}

function autoScrollSidebar(sbEl, clientY) {
  const rect = sbEl.getBoundingClientRect();
  const edge = 36;
  if (clientY < rect.top + edge) {
    sbEl.scrollTop -= Math.ceil((rect.top + edge - clientY) * 0.35);
  } else if (clientY > rect.bottom - edge) {
    sbEl.scrollTop += Math.ceil((clientY - (rect.bottom - edge)) * 0.35);
  }
}

export function renderSidebar() {
  const el = document.getElementById("sb");
  const prevScrollTop = el.querySelector("#sb-scroll")?.scrollTop ?? 0;
  const rootProjects = store.projects.filter((p) => !p.folder_id);
  if (!appSettingsLoaded) {
    refreshAppSettings();
  }

  el.innerHTML = `
    <div class="brand">
      <img class="brand-mark" src="${getBrandLogoUrl()}" alt="" width="24" height="24" />
      <span>Alvior</span>
    </div>
    <div class="nav ${store.view === "mine" ? "on" : ""}" data-view="mine" role="button" tabindex="0" ${store.view === "mine" ? 'aria-current="page"' : ""}>
      ${icons.user}<span class="nav-label">${t("nav.mine")}</span>
    </div>
    <div class="nav ${store.view === "stats" ? "on" : ""}" data-view="stats" role="button" tabindex="0" ${store.view === "stats" ? 'aria-current="page"' : ""}>
      ${icons.chart}<span class="nav-label">${t("nav.analytics")}</span>
    </div>
    <div class="sb-section" data-root-drop>
      <h2>${t("nav.projects")}</h2>
      <div class="sb-section-acts">
        <button type="button" id="btn-new-folder" class="sb-add" title="${t("nav.newFolder")}" aria-label="${t("nav.newFolder")}">${icons.folderPlus}</button>
        <button type="button" id="btn-new-project" class="sb-add" title="${t("nav.newProject")}" aria-label="${t("nav.newProject")}">${icons.plus}</button>
      </div>
    </div>
    <div id="sb-scroll" class="sb-scroll">
      <div class="folders-list">
        ${store.folders.map(renderFolderBlock).join("")}
      </div>
      <div class="root-projects" data-root-drop>
        ${rootProjects.map(renderProjectNav).join("")}
        <div class="root-drop-hint">${t("nav.dropOutOfFolder")}</div>
      </div>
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
              <button type="button" id="sb-timer-stop" class="timer-pill-stop" title="${t("tasks.stopTimer")}" aria-label="${t("nav.stopActiveTimer")}">${icons.stop}</button>
            </div>`
          : ""
      }
      <div class="sb-foot">
        <div class="sb-colophon" title="CRF · Alvior v${esc(appVersion)}">
          <span class="crf-mark" aria-label="CRF">${icons.crfLogo}</span>
          <span class="sb-version">v${esc(appVersion)}</span>
        </div>
        <button type="button" id="btn-settings" class="sb-gear-btn ${settingsPopoverOpen ? "is-open" : ""}" title="${t("nav.settings")}" aria-label="${t("nav.settings")}" aria-haspopup="menu" aria-expanded="${settingsPopoverOpen}">
          ${icons.settings}
          <span class="sb-gear-label">${t("nav.settings")}</span>
        </button>
      </div>
    </div>
  `;

  if (settingsPopoverOpen) {
    renderSettingsPopover();
  }

  const scrollEl = el.querySelector("#sb-scroll");
  if (scrollEl && prevScrollTop > 0) {
    scrollEl.scrollTop = prevScrollTop;
  }

  el.querySelectorAll("[data-view]").forEach((nav) => {
    const go = () => setView(nav.dataset.view);
    nav.addEventListener("click", go);
    nav.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        go();
      }
    });
  });

  el.querySelectorAll("[data-toggle-folder-collapse]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFolderCollapsed(Number(btn.dataset.toggleFolderCollapse));
    });
  });

  el.querySelectorAll("[data-folder-id]").forEach((row) => {
    const folderId = Number(row.dataset.folderId);
    const folder = store.folders.find((f) => f.id === folderId);
    const block = row.closest(".folder-block");

    const openFolder = (e) => {
      if (e?.target instanceof Element && e.target.closest("button")) return;
      if (suppressNextClick) {
        suppressNextClick = false;
        e?.stopPropagation();
        return;
      }
      selectFolder(folderId);
    };

    row.addEventListener("click", openFolder);
    row.addEventListener("keydown", (e) => {
      if (e.target !== row) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectFolder(folderId);
      } else if (e.key === "ArrowRight" && store.collapsedFolders.has(folderId)) {
        e.preventDefault();
        toggleFolderCollapsed(folderId);
      } else if (e.key === "ArrowLeft" && !store.collapsedFolders.has(folderId)) {
        e.preventDefault();
        toggleFolderCollapsed(folderId);
      }
    });

    row.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      if (store.folders.length < 2) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const fromIdx = store.folders.findIndex((f) => f.id === folderId);
      let dragging = false;
      let ghost = null;
      let indicatorEl = null;
      let indicatorClass = "";
      let targetIndex = null;

      const clearIndicator = () => {
        if (indicatorEl && indicatorClass) {
          indicatorEl.classList.remove(indicatorClass);
          indicatorEl = null;
          indicatorClass = "";
        }
      };

      const setIndicator = (nextEl, nextCls) => {
        if (indicatorEl === nextEl && indicatorClass === nextCls) return;
        clearIndicator();
        if (nextEl && nextCls) {
          nextEl.classList.add(nextCls);
          indicatorEl = nextEl;
          indicatorClass = nextCls;
        }
      };

      const onMove = (ev) => {
        if (!dragging) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
          dragging = true;
          block?.classList.add("is-dragging");
          document.body.classList.add("is-sb-dragging", "is-folder-dragging");
          ghost = document.createElement("div");
          ghost.className = "drag-ghost";
          ghost.innerHTML = `<span class="folder-ic" style="color:${esc(folder?.color || "var(--mu)")}">${icons.folder}</span><span>${esc(folder?.name || "")}</span>`;
          document.body.appendChild(ghost);
        }

        ghost.style.transform = `translate3d(${ev.clientX + 12}px, ${ev.clientY + 12}px, 0)`;
        autoScrollSidebar(scrollEl || el, ev.clientY);

        const sbRect = el.getBoundingClientRect();
        if (ev.clientX < sbRect.left - 32 || ev.clientX > sbRect.right + 48) {
          clearIndicator();
          targetIndex = null;
          return;
        }

        const otherBlocks = [...el.querySelectorAll(".folder-block[data-folder-drop]")].filter(
          (b) => Number(b.dataset.folderDrop) !== folderId
        );
        if (otherBlocks.length === 0) {
          clearIndicator();
          targetIndex = null;
          return;
        }

        let chosen = null;
        for (let i = 0; i < otherBlocks.length; i++) {
          const b = otherBlocks[i];
          const rect = b.getBoundingClientRect();
          const mid = rect.top + rect.height / 2;
          if (ev.clientY < mid) {
            chosen = { el: b, cls: "drop-before", index: i };
            break;
          }
        }
        if (!chosen) {
          chosen = {
            el: otherBlocks[otherBlocks.length - 1],
            cls: "drop-after",
            index: otherBlocks.length,
          };
        }

        if (chosen.index === fromIdx) {
          clearIndicator();
          targetIndex = null;
        } else {
          setIndicator(chosen.el, chosen.cls);
          targetIndex = chosen.index;
        }
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        block?.classList.remove("is-dragging");
        document.body.classList.remove("is-sb-dragging", "is-folder-dragging");
        clearIndicator();
        if (ghost) {
          ghost.remove();
          ghost = null;
        }
      };

      const onCancel = () => cleanup();

      const onUp = async () => {
        const wasDragging = dragging;
        const nextIdx = targetIndex;
        cleanup();
        if (wasDragging) {
          suppressNextClick = true;
          window.setTimeout(() => {
            suppressNextClick = false;
          }, 0);
          if (nextIdx !== null) {
            await reorderFolder(folderId, nextIdx);
          }
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  });

  el.querySelectorAll("[data-add-in-folder]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const folderId = Number(btn.dataset.addInFolder);
      openProjectModal({
        title: t("nav.newProject"),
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
        title: t("nav.editFolder"),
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
        title: t("nav.deleteFolder"),
        message: t("nav.deleteFolderMsg", { name: folder.name }),
        onConfirm: () => removeFolder(id),
      });
    });
  });

  el.querySelectorAll("[data-project-id]").forEach((nav) => {
    const projectId = Number(nav.dataset.projectId);
    const project = store.projects.find((p) => p.id === projectId);

    nav.addEventListener("click", (e) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        e.stopPropagation();
        return;
      }
      selectProject(projectId);
    });

    nav.addEventListener("keydown", (e) => {
      if (e.target !== nav) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectProject(projectId);
      }
    });

    nav.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const sourceFid = project?.folder_id ?? null;
      const sourceSiblings = store.projects.filter((p) => (p.folder_id ?? null) === sourceFid);
      const sourceIdx = sourceSiblings.findIndex((p) => p.id === projectId);

      let dragging = false;
      let ghost = null;
      let indicatorEl = null;
      let indicatorClass = "";
      let dropPlan = null; // { folderId: number | null, index: number | null }

      const clearIndicator = () => {
        if (indicatorEl && indicatorClass) {
          indicatorEl.classList.remove(indicatorClass);
          indicatorEl = null;
          indicatorClass = "";
        }
      };

      const setIndicator = (nextEl, nextCls) => {
        if (indicatorEl === nextEl && indicatorClass === nextCls) return;
        clearIndicator();
        if (nextEl && nextCls) {
          nextEl.classList.add(nextCls);
          indicatorEl = nextEl;
          indicatorClass = nextCls;
        }
      };

      const isNoOpPlan = (destFid, targetIndex) => {
        if (destFid !== sourceFid) return false;
        const countWithout = sourceSiblings.length - 1;
        const resolved = targetIndex == null ? countWithout : Math.max(0, Math.min(targetIndex, countWithout));
        return resolved === sourceIdx;
      };

      const pickSiblingSlot = (containerEl, destFid, clientY) => {
        const otherNavs = [...containerEl.querySelectorAll(":scope > .project-nav[data-project-id]")].filter(
          (n) => Number(n.dataset.projectId) !== projectId
        );
        if (otherNavs.length === 0) return null;

        for (let i = 0; i < otherNavs.length; i++) {
          const item = otherNavs[i];
          const rect = item.getBoundingClientRect();
          const mid = rect.top + rect.height / 2;
          if (clientY < mid) {
            return { el: item, cls: "drop-before", folderId: destFid, index: i };
          }
        }
        const last = otherNavs[otherNavs.length - 1];
        return { el: last, cls: "drop-after", folderId: destFid, index: otherNavs.length };
      };

      const onMove = (ev) => {
        if (!dragging) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
          dragging = true;
          nav.classList.add("is-dragging");
          document.body.classList.add("is-sb-dragging", "is-project-dragging");
          if (sourceFid != null) document.body.classList.add("is-from-folder");
          ghost = document.createElement("div");
          ghost.className = "drag-ghost";
          ghost.innerHTML = `<i class="dot" style="background:${esc(project?.color || "var(--ac)")}"></i><span>${esc(project?.name || "")}</span>`;
          document.body.appendChild(ghost);
        }

        ghost.style.transform = `translate3d(${ev.clientX + 12}px, ${ev.clientY + 12}px, 0)`;
        autoScrollSidebar(scrollEl || el, ev.clientY);

        const hit = document.elementFromPoint(ev.clientX, ev.clientY);
        if (!hit || !el.contains(hit)) {
          clearIndicator();
          dropPlan = null;
          return;
        }

        const hitProjectNav = hit.closest(".project-nav[data-project-id]");
        if (hitProjectNav) {
          const targetPid = Number(hitProjectNav.dataset.projectId);
          if (targetPid === projectId) {
            clearIndicator();
            dropPlan = null;
            return;
          }
          const targetProj = store.projects.find((p) => p.id === targetPid);
          const destFid = targetProj?.folder_id ?? null;
          const siblingsWithout = store.projects.filter(
            (p) => (p.folder_id ?? null) === destFid && p.id !== projectId
          );
          const idxInWithout = siblingsWithout.findIndex((p) => p.id === targetPid);
          const rect = hitProjectNav.getBoundingClientRect();
          const before = ev.clientY < rect.top + rect.height / 2;
          const targetIndex = before ? idxInWithout : idxInWithout + 1;

          if (isNoOpPlan(destFid, targetIndex)) {
            clearIndicator();
            dropPlan = null;
          } else {
            setIndicator(hitProjectNav, before ? "drop-before" : "drop-after");
            dropPlan = { folderId: destFid, index: targetIndex };
          }
          return;
        }

        const folderChildren = hit.closest(".folder-children");
        if (folderChildren) {
          const folderBlock = folderChildren.closest("[data-folder-drop]");
          const destFid = Number(folderBlock.dataset.folderDrop);
          const slot = pickSiblingSlot(folderChildren, destFid, ev.clientY);
          if (slot) {
            if (isNoOpPlan(slot.folderId, slot.index)) {
              clearIndicator();
              dropPlan = null;
            } else {
              setIndicator(slot.el, slot.cls);
              dropPlan = { folderId: slot.folderId, index: slot.index };
            }
          } else if (sourceFid !== destFid) {
            setIndicator(folderBlock, "drop-target");
            dropPlan = { folderId: destFid, index: 0 };
          } else {
            clearIndicator();
            dropPlan = null;
          }
          return;
        }

        const folderBlock = hit.closest("[data-folder-drop]");
        if (folderBlock) {
          const destFid = Number(folderBlock.dataset.folderDrop);
          if (sourceFid !== destFid) {
            setIndicator(folderBlock, "drop-target");
            dropPlan = { folderId: destFid, index: null };
          } else {
            clearIndicator();
            dropPlan = null;
          }
          return;
        }

        const rootZone = hit.closest(".root-projects[data-root-drop]");
        if (rootZone) {
          const otherRootNavs = [...rootZone.querySelectorAll(":scope > .project-nav[data-project-id]")].filter(
            (n) => Number(n.dataset.projectId) !== projectId
          );
          const lastRootRect = otherRootNavs.length > 0
            ? otherRootNavs[otherRootNavs.length - 1].getBoundingClientRect()
            : null;
          if (lastRootRect && ev.clientY <= lastRootRect.bottom + 4) {
            const slot = pickSiblingSlot(rootZone, null, ev.clientY);
            if (slot && !isNoOpPlan(slot.folderId, slot.index)) {
              setIndicator(slot.el, slot.cls);
              dropPlan = { folderId: null, index: slot.index };
              return;
            }
            clearIndicator();
            dropPlan = null;
            return;
          }
          if (!isNoOpPlan(null, null)) {
            setIndicator(rootZone, "drop-target");
            dropPlan = { folderId: null, index: null };
          } else {
            clearIndicator();
            dropPlan = null;
          }
          return;
        }

        const sectionZone = hit.closest(".sb-section[data-root-drop]");
        if (sectionZone) {
          if (!isNoOpPlan(null, 0)) {
            setIndicator(sectionZone, "drop-target");
            dropPlan = { folderId: null, index: 0 };
          } else {
            clearIndicator();
            dropPlan = null;
          }
          return;
        }

        clearIndicator();
        dropPlan = null;
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        nav.classList.remove("is-dragging");
        document.body.classList.remove("is-sb-dragging", "is-project-dragging", "is-from-folder");
        clearIndicator();
        if (ghost) {
          ghost.remove();
          ghost = null;
        }
      };

      const onCancel = () => cleanup();

      const onUp = async () => {
        const wasDragging = dragging;
        const plan = dropPlan;
        cleanup();
        if (wasDragging) {
          suppressNextClick = true;
          window.setTimeout(() => {
            suppressNextClick = false;
          }, 0);
          if (plan) {
            try {
              await placeProject(projectId, plan.folderId, plan.index);
            } catch (err) {
              showToast(err instanceof Error ? err.message : String(err));
            }
          }
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  });

  el.querySelectorAll("[data-edit-project], [data-copy-project]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const copying = btn.hasAttribute("data-copy-project");
      const id = Number(btn.dataset.copyProject ?? btn.dataset.editProject);
      const project = store.projects.find((p) => p.id === id);
      if (!project) return;
      openProjectModal({
        title: t(copying ? "nav.copyProject" : "nav.editProject"),
        copying,
        initialName: copying ? projectCopyName(project) : project.name,
        initialColor: project.color,
        initialFolderId: project.folder_id,
        folders: store.folders,
        onSave: copying
          ? ({ name, color, folderId }) => addProject(name, color, folderId, id)
          : (data) => editProject(id, data),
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
        title: t("nav.deleteProject"),
        message: t("nav.deleteProjectMsg", { name: project.name }),
        onConfirm: () => removeProject(id),
      });
    });
  });

  el.querySelector("#btn-new-folder").addEventListener("click", () => {
    openFolderModal({
      title: t("nav.newFolder"),
      onSave: ({ name, color }) => addFolder(name, color),
    });
  });

  el.querySelector("#btn-new-project").addEventListener("click", () => {
    openProjectModal({
      title: t("nav.newProject"),
      folders: store.folders,
      onSave: ({ name, color, folderId }) => addProject(name, color, folderId),
    });
  });

  el.querySelector("#btn-settings")?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSettingsPopover();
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
