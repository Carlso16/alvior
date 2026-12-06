import "./styles.css";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { renderAnalyticsView } from "./components/analytics.js";
import { renderSidebar } from "./components/sidebar.js";
import { renderTaskDrawer } from "./components/task-drawer.js";
import { cleanupVirtualList, renderMyTasksView, renderProjectView } from "./components/task-list.js";
import { onLangChange, t } from "./i18n/index.js";
import { initStore, selectTask, store, subscribe } from "./state/store.js";
import { fmtElapsed } from "./utils/format.js";

let timerTickId = null;

try {
  const savedTheme = localStorage.getItem("taskflow-theme");
  if (savedTheme === "light" || savedTheme === "dark") {
    document.documentElement.dataset.theme = savedTheme;
  }
} catch {
  // Ignorar si storage no esta disponible
}

function syncTimerTicker() {
  if (store.activeTimer && !timerTickId) {
    timerTickId = window.setInterval(() => {
      if (!store.activeTimer) return;
      const text = fmtElapsed(store.activeTimer.started_at);
      document.querySelectorAll("[data-timer-elapsed]").forEach((el) => {
        el.textContent = text;
      });
    }, 1000);
  } else if (!store.activeTimer && timerTickId) {
    window.clearInterval(timerTickId);
    timerTickId = null;
  }
}

function syncLandmarks() {
  const sb = document.getElementById("sb");
  const dr = document.getElementById("dr");
  if (sb) sb.setAttribute("aria-label", t("landmark.nav"));
  if (dr) dr.setAttribute("aria-label", t("landmark.drawer"));
}

function render() {
  syncLandmarks();
  renderSidebar();
  const main = document.getElementById("mn");

  if (store.view === "mine") {
    renderMyTasksView(main);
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

document.addEventListener("click", (e) => {
  if (!store.selectedTaskId) return;
  const target = e.target;
  if (!(target instanceof Element)) return;
  if (
    target.closest("#dr") ||
    target.closest("[data-task-id]") ||
    target.closest("#modal-root") ||
    target.closest("#sb-timer-open")
  ) {
    return;
  }
  selectTask(null);
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !store.selectedTaskId) return;
  const modal = document.getElementById("modal-root");
  if (modal && !modal.hidden) return;
  selectTask(null);
});

function revealMainWindow() {
  requestAnimationFrame(() => {
    const win = getCurrentWindow();
    win.show().then(() => win.setFocus()).catch(() => {});
  });
}

initStore()
  .then(revealMainWindow)
  .catch((err) => {
    console.error("Error inicializando Taskflow:", err);
    document.getElementById("mn").innerHTML = `
      <h1>${t("common.startError")}</h1>
      <p class="m">${String(err)}</p>
    `;
    revealMainWindow();
  });
