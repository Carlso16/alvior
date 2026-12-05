import { addProject, addTask, cycleTaskStatus, selectTask, store, toggleTimer } from "../state/store.js";
import { esc, fmtElapsed, fmtMinutes, STATUSES, today } from "../utils/format.js";
import { icons, priorityIcon } from "../utils/icons.js";
import { openProjectModal } from "./modals.js";

function renderRow(task, { showProject = false } = {}) {
  const isLate = Boolean(task.due_date && task.due_date < today() && task.status !== 3);
  const assignee = task.assignee_name || "—";
  const isTimerRunning = store.activeTimer?.task_id === task.id;

  return `
    <div class="row ${task.status === 3 ? "is-done" : ""}" data-task-id="${task.id}">
      <span class="sd s${task.status}" data-cycle-task="${task.id}" title="Cambiar estado"></span>
      <span class="t">${esc(task.title)}</span>
      ${
        showProject && task.project_name
          ? `<span class="proj-chip"><i class="dot" style="background:${esc(task.project_color)}"></i><span>${esc(task.project_name)}</span></span>`
          : ""
      }
      <button type="button" class="row-timer-btn ${isTimerRunning ? "is-running" : ""}" data-toggle-timer="${task.id}" title="${isTimerRunning ? "Parar timer" : "Iniciar timer"}">
        ${icons.clock}${isTimerRunning ? `<span data-timer-elapsed>${fmtElapsed(store.activeTimer.started_at)}</span>` : ""}
      </button>
      ${priorityIcon(task.priority)}
      <span class="m ${isLate ? "late" : ""}">${esc(task.due_date || "")}</span>
      ${task.total_minutes ? `<span class="m">${fmtMinutes(task.total_minutes)}</span>` : ""}
      <span class="av" title="${esc(assignee)}">${esc(assignee[0].toUpperCase())}</span>
    </div>
  `;
}

function renderGroups(tasks, { showProject = false, emptyText = "Aún no hay tareas en este proyecto." } = {}) {
  const html = STATUSES.map((label, idx) => {
    const status = idx + 1;
    const items = tasks.filter((t) => t.status === status);
    if (items.length === 0) return "";
    return `
      <div class="grp">
        <p class="gh"><span class="sd s${status}"></span>${label} (${items.length})</p>
        <div class="grp-list">
          ${items.map((t) => renderRow(t, { showProject })).join("")}
        </div>
      </div>
    `;
  }).join("");

  return html || `<p class="m">${esc(emptyText)}</p>`;
}

function bindTaskListEvents(container) {
  container.querySelectorAll("[data-cycle-task]").forEach((dot) => {
    dot.addEventListener("click", (e) => {
      e.stopPropagation();
      cycleTaskStatus(Number(dot.dataset.cycleTask));
    });
  });

  container.querySelectorAll("[data-toggle-timer]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleTimer(Number(btn.dataset.toggleTimer));
    });
  });

  container.querySelectorAll("[data-task-id]").forEach((row) => {
    row.addEventListener("click", () => {
      selectTask(Number(row.dataset.taskId));
    });
  });
}

export function renderProjectView(container) {
  const project = store.projects.find((p) => p.id === store.activeProjectId);

  if (!project) {
    container.innerHTML = `
      <h2>Taskflow</h2>
      <p class="m" style="margin-bottom:14px">Crea un proyecto para empezar a añadir tareas.</p>
      <button id="empty-new-project" class="pri">+ Nuevo proyecto</button>
    `;
    container.querySelector("#empty-new-project").addEventListener("click", () => {
      openProjectModal({
        title: "Nuevo proyecto",
        onSave: ({ name, color }) => addProject(name, color),
      });
    });
    return;
  }

  container.innerHTML = `
    <div class="page-head">
      <h2><i class="dot" style="background:${esc(project.color)}"></i> ${esc(project.name)}</h2>
    </div>
    <div class="add">
      <input id="new-task-input" placeholder="Nueva tarea y Enter…" />
      <button id="new-task-btn" class="pri">Añadir</button>
    </div>
    ${renderGroups(store.tasks)}
  `;

  const input = container.querySelector("#new-task-input");
  const submit = async () => {
    const title = input.value.trim();
    if (!title) return;
    input.value = "";
    await addTask(project.id, title);
    const nextInput = document.getElementById("new-task-input");
    if (nextInput) nextInput.focus();
  };

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit();
  });
  container.querySelector("#new-task-btn").addEventListener("click", submit);
  bindTaskListEvents(container);
}

export function renderMyTasksView(container) {
  const openCount = store.tasks.filter((t) => t.status !== 3).length;
  const totalMinutes = store.tasks.reduce((sum, t) => sum + (t.total_minutes || 0), 0);

  container.innerHTML = `
    <div class="page-head">
      <h2>Mis tareas</h2>
      <span class="m">${openCount} abiertas, ${fmtMinutes(totalMinutes)} registradas</span>
    </div>
    ${renderGroups(store.tasks, {
      showProject: true,
      emptyText: "No tienes tareas asignadas en ningún proyecto.",
    })}
  `;

  bindTaskListEvents(container);
}
