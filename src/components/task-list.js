import { getStatuses, t } from "../i18n/index.js";
import { addProject, addTask, cycleTaskStatus, selectTask, store, toggleTimer } from "../state/store.js";
import { dueCountdown, esc, fmtElapsed, fmtMinutes } from "../utils/format.js";
import { icons, priorityIcon } from "../utils/icons.js";
import { mountVirtualList, VIRTUAL_THRESHOLD } from "../utils/virtual-list.js";
import { openProjectModal } from "./modals.js";

let destroyVirtualList = null;

export function cleanupVirtualList() {
  if (destroyVirtualList) {
    destroyVirtualList();
    destroyVirtualList = null;
  }
}

function renderRow(task, { showProject = false, virtual = false } = {}) {
  const assignee = task.assignee_name || "—";
  const isTimerRunning = store.activeTimer?.task_id === task.id;
  const dueInfo = dueCountdown(task.due_date, task.status);
  const timerTitle = isTimerRunning ? t("tasks.stopTimer") : t("tasks.startTimer");
  const timerAria = isTimerRunning
    ? t("tasks.stopTimerOf", { title: task.title })
    : t("tasks.startTimerOf", { title: task.title });

  return `
    <div class="row ${task.status === 3 ? "is-done" : ""} ${virtual ? "vrow-task" : ""}" data-task-id="${task.id}" role="button" tabindex="0">
      <button type="button" class="sd-btn" data-cycle-task="${task.id}" title="${t("tasks.cycleStatus")}" aria-label="${esc(t("tasks.cycleStatusOf", { title: task.title }))}">
        <span class="sd s${task.status}"></span>
      </button>
      <span class="t">${esc(task.title)}</span>
      ${
        showProject && task.project_name
          ? `<span class="proj-chip"><i class="dot" style="background:${esc(task.project_color)}"></i><span>${esc(task.project_name)}</span></span>`
          : ""
      }
      <button type="button" class="row-timer-btn ${isTimerRunning ? "is-running" : ""}" data-toggle-timer="${task.id}" title="${timerTitle}" aria-label="${esc(timerAria)}">
        ${icons.clock}${
          isTimerRunning
            ? `<span data-timer-elapsed>${fmtElapsed(store.activeTimer.started_at)}</span>${icons.stopSm}`
            : icons.playSm
        }
      </button>
      ${priorityIcon(task.priority)}
      ${
        dueInfo
          ? `<span class="due-pill ${dueInfo.tone}" title="${esc(t("due.tooltip", { date: task.due_date }))}">${esc(dueInfo.text)}</span>`
          : ""
      }
      ${task.total_minutes ? `<span class="m">${fmtMinutes(task.total_minutes)}</span>` : ""}
      <span class="av" title="${esc(assignee)}" aria-hidden="true">${esc(assignee[0].toUpperCase())}</span>
    </div>
  `;
}

function renderGroups(tasks, { showProject = false, emptyText = t("tasks.emptyProject") } = {}) {
  const statuses = getStatuses();
  const html = statuses
    .map((label, idx) => {
      const status = idx + 1;
      const items = tasks.filter((tItem) => tItem.status === status);
      if (items.length === 0) return "";
      return `
      <div class="grp">
        <p class="gh"><span class="sd s${status}"></span>${esc(label)} (${items.length})</p>
        <div class="grp-list">
          ${items.map((tItem) => renderRow(tItem, { showProject })).join("")}
        </div>
      </div>
    `;
    })
    .join("");

  return html || `<p class="m">${esc(emptyText)}</p>`;
}

function handleTaskClick(e) {
  const cycleEl = e.target.closest("[data-cycle-task]");
  if (cycleEl) {
    e.stopPropagation();
    cycleTaskStatus(Number(cycleEl.dataset.cycleTask));
    return;
  }
  const timerEl = e.target.closest("[data-toggle-timer]");
  if (timerEl) {
    e.stopPropagation();
    toggleTimer(Number(timerEl.dataset.toggleTimer));
    return;
  }
  const rowEl = e.target.closest("[data-task-id]");
  if (rowEl) {
    selectTask(Number(rowEl.dataset.taskId));
  }
}

function handleTaskKeyDown(e) {
  if (e.key !== "Enter" && e.key !== " ") return;
  const target = e.target;
  if (!(target instanceof Element) || !target.matches("[data-task-id]")) return;
  e.preventDefault();
  selectTask(Number(target.dataset.taskId));
}

function renderTasksInto(scrollContainer, host, tasks, { showProject = false, emptyText } = {}) {
  cleanupVirtualList();

  if (tasks.length <= VIRTUAL_THRESHOLD) {
    host.innerHTML = renderGroups(tasks, { showProject, emptyText });
    host.onclick = handleTaskClick;
    host.onkeydown = handleTaskKeyDown;
    return;
  }

  host.onclick = null;
  host.onkeydown = handleTaskKeyDown;
  const statuses = getStatuses();
  const flatItems = [];
  statuses.forEach((label, idx) => {
    const status = idx + 1;
    const group = tasks.filter((tItem) => tItem.status === status);
    if (group.length === 0) return;
    flatItems.push({ type: "header", status, label, count: group.length, height: 38 });
    for (const task of group) {
      flatItems.push({ type: "task", task, height: 42 });
    }
  });

  destroyVirtualList = mountVirtualList({
    scrollContainer,
    host,
    items: flatItems,
    renderItem: (item) =>
      item.type === "header"
        ? `<div class="vrow-header"><span class="sd s${item.status}"></span>${esc(item.label)} (${item.count})</div>`
        : renderRow(item.task, { showProject, virtual: true }),
    onClick: handleTaskClick,
  });
}

export function renderProjectView(container) {
  cleanupVirtualList();
  const project = store.projects.find((p) => p.id === store.activeProjectId);

  if (!project) {
    container.innerHTML = `
      <h1>Taskflow</h1>
      <p class="m" style="margin-bottom:14px">${t("tasks.emptyNoProjects")}</p>
      <button id="empty-new-project" class="pri">${t("tasks.newProjectBtn")}</button>
    `;
    container.querySelector("#empty-new-project").addEventListener("click", () => {
      openProjectModal({
        title: t("nav.newProject"),
        folders: store.folders,
        onSave: ({ name, color, folderId }) => addProject(name, color, folderId),
      });
    });
    return;
  }

  container.innerHTML = `
    <div class="page-head">
      <h1><i class="dot" style="background:${esc(project.color)}"></i> ${esc(project.name)}</h1>
    </div>
    <div class="add">
      <input id="new-task-input" placeholder="${t("tasks.newTaskPlaceholder")}" aria-label="${t("tasks.newTaskPlaceholder")}" />
      <button id="new-task-btn" class="pri">${t("common.add")}</button>
    </div>
    <div id="task-list-host"></div>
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

  renderTasksInto(container, container.querySelector("#task-list-host"), store.tasks, {
    showProject: false,
    emptyText: t("tasks.emptyProject"),
  });
}

export function renderMyTasksView(container) {
  cleanupVirtualList();
  const openCount = store.tasks.filter((tItem) => tItem.status !== 3).length;
  const totalMinutes = store.tasks.reduce((sum, tItem) => sum + (tItem.total_minutes || 0), 0);

  container.innerHTML = `
    <div class="page-head">
      <h1>${t("nav.mine")}</h1>
      <span class="m">${esc(t("tasks.mineSummary", { open: openCount, time: fmtMinutes(totalMinutes) }))}</span>
    </div>
    <div id="task-list-host"></div>
  `;

  renderTasksInto(container, container.querySelector("#task-list-host"), store.tasks, {
    showProject: true,
    emptyText: t("tasks.emptyMine"),
  });
}
