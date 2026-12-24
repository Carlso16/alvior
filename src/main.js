import "./styles.css";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { renderAnalyticsView } from "./components/analytics.js";
import { openConfirmModal } from "./components/modals.js";
import {
  closeSettingsPopover,
  isSettingsPopoverOpen,
  renderSidebar,
  syncTrayLocale,
} from "./components/sidebar.js";
import { closeAnyScopeSelect } from "./components/scope-select.js";
import { renderTaskDrawer } from "./components/task-drawer.js";
import {
  cleanupVirtualList,
  renderFolderView,
  renderMyTasksView,
  renderProjectView,
} from "./components/task-list.js";
import { onLangChange, t } from "./i18n/index.js";
import {
  initStore,
  removeFolder,
  removeProject,
  removeTask,
  selectTask,
  setFocusedFolder,
  store,
  subscribe,
} from "./state/store.js";
import { fmtElapsed } from "./utils/format.js";
import { initTheme, syncThemeIcon } from "./utils/theme.js";

let timerTickId = null;

initTheme();

function updateTimerElapsedDom() {
  if (!store.activeTimer || document.hidden) return;
  const text = fmtElapsed(store.activeTimer.started_at);
  document.querySelectorAll("[data-timer-elapsed]").forEach((el) => {
    el.textContent = text;
  });
}

function syncTimerTicker() {
  if (store.activeTimer && !timerTickId) {
    timerTickId = window.setInterval(updateTimerElapsedDom, 1000);
  } else if (!store.activeTimer && timerTickId) {
    window.clearInterval(timerTickId);
    timerTickId = null;
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateTimerElapsedDom();
});

function syncLandmarks() {
  const sb = document.getElementById("sb");
  const dr = document.getElementById("dr");
  if (sb) sb.setAttribute("aria-label", t("landmark.nav"));
  if (dr) dr.setAttribute("aria-label", t("landmark.drawer"));
}

function render() {
  closeAnyScopeSelect();
  syncLandmarks();
  renderSidebar();
  const main = document.getElementById("mn");

  if (store.view === "mine") {
    renderMyTasksView(main);
  } else if (store.view === "folder") {
    renderFolderView(main);
  } else if (store.view === "stats") {
    cleanupVirtualList();
    renderAnalyticsView(main);
  } else {
    renderProjectView(main);
  }

  renderTaskDrawer();
  syncTimerTicker();
}

subscribe(render);
onLangChange(render);

const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "tel", "email", "password", "number"]);

function isTextEditableElement(el) {
  if (!(el instanceof Element)) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has((el.type || "text").toLowerCase());
  }
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  return Boolean(el.closest('[contenteditable="true"], [contenteditable=""]'));
}

function isInteractiveInput(el) {
  if (!(el instanceof Element)) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return isTextEditableElement(el);
}

function resolveDeleteTarget() {
  const active = document.activeElement instanceof Element ? document.activeElement : null;

  const folderEl = active?.closest("[data-folder-id]");
  if (folderEl) {
    const folder = store.folders.find((f) => f.id === Number(folderEl.dataset.folderId));
    if (folder) return { kind: "folder", item: folder };
  }

  const projectEl = active?.closest("[data-project-id]");
  if (projectEl) {
    const project = store.projects.find((p) => p.id === Number(projectEl.dataset.projectId));
    if (project) return { kind: "project", item: project };
  }

  const taskEl = active?.closest("[data-task-id]");
  if (taskEl) {
    const task = store.tasks.find((tItem) => tItem.id === Number(taskEl.dataset.taskId));
    if (task) return { kind: "task", item: task };
  }

  if (store.selectedTaskId != null) {
    const task = store.tasks.find((tItem) => tItem.id === store.selectedTaskId);
    if (task) return { kind: "task", item: task };
  }

  if (store.focusedFolderId != null) {
    const folder = store.folders.find((f) => f.id === store.focusedFolderId);
    if (folder) return { kind: "folder", item: folder };
  }

  if (store.view === "folder" && store.activeFolderId != null) {
    const folder = store.folders.find((f) => f.id === store.activeFolderId);
    if (folder) return { kind: "folder", item: folder };
  }

  if (store.view === "project" && store.activeProjectId != null) {
    const project = store.projects.find((p) => p.id === store.activeProjectId);
    if (project) return { kind: "project", item: project };
  }

  return null;
}

document.addEventListener("contextmenu", (e) => {
  if (!isTextEditableElement(e.target)) {
    e.preventDefault();
  }
});

const DRAWER_KEEP_OPEN_SELECTOR = [
  "#dr",
  "#modal-root",
  "#settings-popover",
  "#btn-settings",
  "[data-task-id]",
  "[data-open-task]",
  ".week-card-acts",
  "[data-toggle-status]",
  ".an-tabs",
  ".filter-bar",
  ".list-toolbar",
  ".folder-proj-strip",
  "[data-gantt-group]",
  "[data-gantt-jump]",
  "#gantt-unsched-toggle",
  ".sort-bar",
  ".add",
  ".timer-pill",
  ".tools",
  "[data-toggle-folder-collapse]",
  ".sb-section-acts",
  ".nav-act",
].join(", ");

function isProtectedPath(target, path) {
  if (target instanceof Element && target.closest(DRAWER_KEEP_OPEN_SELECTOR)) {
    return true;
  }
  const dr = document.getElementById("dr");
  const modal = document.getElementById("modal-root");
  if (Array.isArray(path)) {
    for (const node of path) {
      if (node === dr || node === modal) return true;
      if (node instanceof Element && node.matches(DRAWER_KEEP_OPEN_SELECTOR)) return true;
    }
  }
  return false;
}

let pointerState = {
  active: false,
  protected: true,
  x: 0,
  y: 0,
};

document.addEventListener(
  "pointerdown",
  (e) => {
    const modal = document.getElementById("modal-root");
    const modalOpen = Boolean(modal && !modal.hidden);
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    pointerState = {
      active: e.button === 0,
      protected:
        e.button !== 0 ||
        modalOpen ||
        document.body.classList.contains("is-sb-dragging") ||
        document.body.classList.contains("is-week-dragging") ||
        isProtectedPath(e.target, path),
      x: e.clientX,
      y: e.clientY,
    };
  },
  true
);

document.addEventListener("click", (e) => {
  const target = e.target;
  const down = pointerState;
  pointerState = { active: false, protected: true, x: 0, y: 0 };

  if (!(target instanceof Element)) return;

  const path = typeof e.composedPath === "function" ? e.composedPath() : [];
  const modal = document.getElementById("modal-root");
  const modalOpen = Boolean(modal && !modal.hidden);

  const shouldCloseDrawer =
    Boolean(store.selectedTaskId) &&
    !modalOpen &&
    !e.defaultPrevented &&
    down.active &&
    !down.protected &&
    e.button === 0 &&
    e.detail > 0 &&
    Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 &&
    target.isConnected &&
    !isProtectedPath(target, path);

  if (
    store.focusedFolderId != null &&
    target.isConnected &&
    !target.closest("[data-folder-id]") &&
    !target.closest("#modal-root")
  ) {
    setFocusedFolder(null);
  }

  if (shouldCloseDrawer) {
    selectTask(null);
  }
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
    e.preventDefault();
    return;
  }

  const modal = document.getElementById("modal-root");
  if (modal && !modal.hidden) return;

  if (e.key === "Escape" && isSettingsPopoverOpen()) {
    e.preventDefault();
    closeSettingsPopover();
    return;
  }

  if (e.key === "Escape" && store.selectedTaskId) {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest("#dr") && isInteractiveInput(active)) {
      e.preventDefault();
      active.blur();
      return;
    }
    selectTask(null);
    return;
  }

  if (e.key !== "Delete" && e.key !== "Backspace") return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (isInteractiveInput(e.target) || isInteractiveInput(document.activeElement)) return;

  const target = resolveDeleteTarget();
  if (!target) return;

  e.preventDefault();
  if (target.kind === "task") {
    openConfirmModal({
      title: t("drawer.deleteTask"),
      message: t("drawer.deleteTaskMsg", { title: target.item.title }),
      onConfirm: () => removeTask(target.item.id),
    });
  } else if (target.kind === "folder") {
    openConfirmModal({
      title: t("nav.deleteFolder"),
      message: t("nav.deleteFolderMsg", { name: target.item.name }),
      onConfirm: () => removeFolder(target.item.id),
    });
  } else if (target.kind === "project") {
    openConfirmModal({
      title: t("nav.deleteProject"),
      message: t("nav.deleteProjectMsg", { name: target.item.name }),
      onConfirm: () => removeProject(target.item.id),
    });
  }
});

let mainWindowRevealed = false;
function revealMainWindow() {
  if (mainWindowRevealed) return;
  mainWindowRevealed = true;
  syncTrayLocale();
  const win = getCurrentWindow();
  win
    .show()
    .then(() => {
      syncThemeIcon(true);
      return win.setFocus();
    })
    .catch(() => {});
}

listen("alvior:request-tray-close", () => {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  window.setTimeout(() => {
    invoke("close_to_tray").catch(() => {});
  }, 80);
}).catch(() => {});

onLangChange(syncTrayLocale);

initStore()
  .then(revealMainWindow)
  .catch((err) => {
    console.error("Error inicializando Alvior:", err);
    document.getElementById("mn").innerHTML = `
      <h1>${t("common.startError")}</h1>
      <p class="m">${String(err)}</p>
    `;
    revealMainWindow();
  });
