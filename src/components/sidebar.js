import logoUrl from "../assets/logo.png";
import { addProject, editProject, removeProject, selectProject, setView, store } from "../state/store.js";
import { esc } from "../utils/format.js";
import { openConfirmModal, openProjectModal } from "./modals.js";

function toggleTheme() {
  const root = document.documentElement;
  const isDark =
    getComputedStyle(root).colorScheme === "dark" ||
    (matchMedia("(prefers-color-scheme: dark)").matches && root.dataset.theme !== "light");
  root.dataset.theme = isDark ? "light" : "dark";
}

export function renderSidebar() {
  const el = document.getElementById("sb");

  el.innerHTML = `
    <div class="brand">
      <img class="brand-mark" src="${logoUrl}" alt="" width="24" height="24" />
      <span>Taskflow</span>
    </div>
    <div class="nav ${store.view === "mine" ? "on" : ""}" data-view="mine">
      <span>👤</span><span class="nav-label">Mis tareas</span>
    </div>
    <div class="nav ${store.view === "stats" ? "on" : ""}" data-view="stats">
      <span>📊</span><span class="nav-label">Análisis</span>
    </div>
    <div class="sb-section">
      <h4>Proyectos</h4>
      <button id="btn-new-project" class="sb-add" title="Nuevo proyecto">+</button>
    </div>
    ${store.projects
      .map(
        (p) => `
      <div class="nav ${store.view === "project" && store.activeProjectId === p.id ? "on" : ""}" data-project-id="${p.id}">
        <i class="dot" style="background:${esc(p.color)}"></i>
        <span class="nav-label">${esc(p.name)}</span>
        <button class="nav-act" data-edit-project="${p.id}" title="Editar proyecto">✎</button>
        <button class="nav-act" data-del-project="${p.id}" title="Eliminar proyecto">✕</button>
      </div>`
      )
      .join("")}
    <div class="tools">
      <button id="btn-theme" title="Cambiar tema">◐ Tema</button>
    </div>
  `;

  el.querySelectorAll("[data-view]").forEach((nav) => {
    nav.addEventListener("click", () => setView(nav.dataset.view));
  });

  el.querySelectorAll("[data-project-id]").forEach((nav) => {
    nav.addEventListener("click", () => selectProject(Number(nav.dataset.projectId)));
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

  el.querySelector("#btn-new-project").addEventListener("click", () => {
    openProjectModal({
      title: "Nuevo proyecto",
      onSave: ({ name, color }) => addProject(name, color),
    });
  });

  el.querySelector("#btn-theme").addEventListener("click", toggleTheme);
}
