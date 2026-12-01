import "./styles.css";
import { renderAnalyticsPlaceholder, renderMinePlaceholder } from "./components/analytics.js";
import { renderSidebar } from "./components/sidebar.js";
import { renderTaskDrawer } from "./components/task-drawer.js";
import { renderProjectView } from "./components/task-list.js";
import { initStore, store, subscribe } from "./state/store.js";

function render() {
  renderSidebar();
  const main = document.getElementById("mn");

  if (store.view === "mine") {
    renderMinePlaceholder(main);
  } else if (store.view === "stats") {
    renderAnalyticsPlaceholder(main);
  } else {
    renderProjectView(main);
  }

  renderTaskDrawer();
}

subscribe(render);

initStore().catch((err) => {
  console.error("Error inicializando Taskflow:", err);
  document.getElementById("mn").innerHTML = `
    <h2>Error al iniciar</h2>
    <p class="m">${String(err)}</p>
  `;
});
