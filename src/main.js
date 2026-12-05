import "./styles.css";
import { renderAnalyticsView } from "./components/analytics.js";
import { renderSidebar } from "./components/sidebar.js";
import { renderTaskDrawer } from "./components/task-drawer.js";
import { renderMyTasksView, renderProjectView } from "./components/task-list.js";
import { initStore, store, subscribe } from "./state/store.js";
import { fmtElapsed } from "./utils/format.js";

let timerTickId = null;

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

function render() {
  renderSidebar();
  const main = document.getElementById("mn");

  if (store.view === "mine") {
    renderMyTasksView(main);
  } else if (store.view === "stats") {
    renderAnalyticsView(main);
  } else {
    renderProjectView(main);
  }

  renderTaskDrawer();
  syncTimerTicker();
}

subscribe(render);

initStore().catch((err) => {
  console.error("Error inicializando Taskflow:", err);
  document.getElementById("mn").innerHTML = `
    <h2>Error al iniciar</h2>
    <p class="m">${String(err)}</p>
  `;
});
