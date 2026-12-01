import { addUser, patchTask, removeTask, selectTask, store } from "../state/store.js";
import { esc, PRIORITIES, STATUSES } from "../utils/format.js";

export function renderTaskDrawer() {
  const drawer = document.getElementById("dr");
  const task = store.selectedTaskId ? store.tasks.find((t) => t.id === store.selectedTaskId) : null;

  if (!task) {
    drawer.hidden = true;
    drawer.innerHTML = "";
    return;
  }

  const project = store.projects.find((p) => p.id === task.project_id);
  drawer.hidden = false;

  drawer.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span class="m">${esc(project?.name || "")}</span>
      <span>
        <button id="dr-delete" title="Eliminar tarea">🗑</button>
        <button id="dr-close" title="Cerrar">✕</button>
      </span>
    </div>
    <h3 id="dr-title" contenteditable="true">${esc(task.title)}</h3>
    <div class="f">
      <label for="dr-status">Estado</label>
      <select id="dr-status">
        ${STATUSES.map((s, i) => `<option value="${i + 1}" ${task.status === i + 1 ? "selected" : ""}>${s}</option>`).join("")}
      </select>

      <label for="dr-priority">Prioridad</label>
      <select id="dr-priority">
        ${PRIORITIES.map((p, i) => `<option value="${i}" ${task.priority === i ? "selected" : ""}>${p}</option>`).join("")}
      </select>

      <label for="dr-assignee">Asignado</label>
      <div style="display:flex;gap:6px">
        <select id="dr-assignee" style="flex:1">
          <option value="">Sin asignar</option>
          ${store.users.map((u) => `<option value="${u.id}" ${task.assignee_id === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}
        </select>
        <button type="button" id="dr-add-user" title="Añadir persona">+</button>
      </div>

      <label for="dr-due">Fecha límite</label>
      <input id="dr-due" type="date" value="${esc(task.due_date || "")}" />
    </div>
    <textarea id="dr-desc" rows="4" style="width:100%" placeholder="Descripción…">${esc(task.description)}</textarea>
    <div class="sec">Comentarios y archivos</div>
    <p class="m">Disponible en la Fase 2.</p>
  `;

  drawer.querySelector("#dr-close").addEventListener("click", () => selectTask(null));
  drawer.querySelector("#dr-delete").addEventListener("click", () => removeTask(task.id));

  const titleEl = drawer.querySelector("#dr-title");
  titleEl.addEventListener("blur", () => {
    const next = titleEl.textContent.trim();
    if (next && next !== task.title) patchTask(task.id, "title", next);
    else titleEl.textContent = task.title;
  });
  titleEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      titleEl.blur();
    }
  });

  drawer.querySelector("#dr-status").addEventListener("change", (e) => {
    patchTask(task.id, "status", Number(e.target.value));
  });
  drawer.querySelector("#dr-priority").addEventListener("change", (e) => {
    patchTask(task.id, "priority", Number(e.target.value));
  });
  drawer.querySelector("#dr-assignee").addEventListener("change", (e) => {
    const val = e.target.value ? Number(e.target.value) : null;
    patchTask(task.id, "assignee_id", val);
  });
  drawer.querySelector("#dr-due").addEventListener("change", (e) => {
    patchTask(task.id, "due_date", e.target.value || null);
  });
  drawer.querySelector("#dr-desc").addEventListener("blur", (e) => {
    if (e.target.value !== task.description) patchTask(task.id, "description", e.target.value);
  });

  drawer.querySelector("#dr-add-user").addEventListener("click", async () => {
    const name = window.prompt("Nombre de la persona");
    if (!name || !name.trim()) return;
    const newId = await addUser(name);
    await patchTask(task.id, "assignee_id", newId);
  });
}
