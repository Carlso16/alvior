import { getStatuses, t } from "../i18n/index.js";
import {
  addProject,
  addTask,
  cycleTaskStatus,
  selectTask,
  setFolderProjectFilter,
  setMineScope,
  setTaskSort,
  store,
  toggleStatusCollapsed,
  toggleTaskSortDir,
  toggleTimer,
} from "../state/store.js";
import { countChecklist } from "../utils/checklist.js";
import { dueCountdown, esc, fmtElapsed, fmtMinutes } from "../utils/format.js";
import { icons, priorityIcon } from "../utils/icons.js";
import { sortTasks } from "../utils/task-sort.js";
import { mountVirtualList, VIRTUAL_THRESHOLD } from "../utils/virtual-list.js";
import { openProjectModal } from "./modals.js";
import { bindScopeSelect, renderScopeSelect } from "./scope-select.js";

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
  const cl = countChecklist(task.description);
  const timerTitle = isTimerRunning ? t("tasks.stopTimer") : t("tasks.startTimer");
  const timerAria = isTimerRunning
    ? t("tasks.stopTimerOf", { title: task.title })
    : t("tasks.startTimerOf", { title: task.title });

  return `
    <div class="row ${task.status === 3 ? "is-done" : ""} ${store.selectedTaskId === task.id ? "on" : ""} ${virtual ? "vrow-task" : ""}" data-task-id="${task.id}" role="button" tabindex="0">
      <button type="button" class="sd-btn" data-cycle-task="${task.id}" title="${t("tasks.cycleStatus")}" aria-label="${esc(t("tasks.cycleStatusOf", { title: task.title }))}">
        <span class="sd s${task.status}"></span>
      </button>
      <span class="t"><span class="t-text">${esc(task.title)}</span></span>
      ${
        showProject && task.project_name
          ? `<span class="proj-chip"><i class="dot" style="background:${esc(task.project_color)}"></i><span>${esc(task.project_name)}</span></span>`
          : ""
      }
      ${
        cl.total > 0
          ? `<span class="cl-pill ${cl.done === cl.total ? "is-all-done" : ""}" title="${esc(t("tasks.checklistProgress", { done: cl.done, total: cl.total }))}">${icons.checkSquare}<span>${cl.done}/${cl.total}</span></span>`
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

const STATUS_DISPLAY_ORDER = [2, 1, 3]; // En curso -> Pendiente -> Hecha

function renderGroupHeader(status, label, count, { virtual = false } = {}) {
  const cls = virtual ? "vrow-header" : "gh";
  const collapsed = store.collapsedStatuses.has(status);
  const tip = collapsed ? t("tasks.showGroup", { label }) : t("tasks.hideGroup", { label });
  return `
    <button type="button" class="${cls} gh-toggle ${collapsed ? "is-collapsed" : ""}" data-toggle-status="${status}" aria-expanded="${!collapsed}" title="${esc(tip)}">
      <span class="gh-chev" aria-hidden="true">${icons.chevron}</span>
      <span class="sd s${status}"></span>
      <span>${esc(label)} (${count})</span>
    </button>
  `;
}

function renderGroups(tasks, { showProject = false, emptyText = t("tasks.emptyProject") } = {}) {
  const statuses = getStatuses();
  const html = STATUS_DISPLAY_ORDER.map((status) => {
    const label = statuses[status - 1];
    const items = tasks.filter((tItem) => tItem.status === status);
    if (items.length === 0) return "";
    const isCollapsed = store.collapsedStatuses.has(status);
    return `
      <div class="grp ${isCollapsed ? "is-collapsed" : ""}">
        ${renderGroupHeader(status, label, items.length)}
        ${
          isCollapsed
            ? ""
            : `<div class="grp-list">
                ${items.map((tItem) => renderRow(tItem, { showProject })).join("")}
              </div>`
        }
      </div>
    `;
  }).join("");

  return html || `<p class="m">${esc(emptyText)}</p>`;
}

function handleTaskClick(e) {
  const toggleStatusEl = e.target.closest("[data-toggle-status]");
  if (toggleStatusEl) {
    e.stopPropagation();
    toggleStatusCollapsed(Number(toggleStatusEl.dataset.toggleStatus));
    return;
  }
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
  STATUS_DISPLAY_ORDER.forEach((status) => {
    const label = statuses[status - 1];
    const group = tasks.filter((tItem) => tItem.status === status);
    if (group.length === 0) return;
    flatItems.push({ type: "header", status, label, count: group.length, height: 38 });
    if (store.collapsedStatuses.has(status)) return;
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
        ? renderGroupHeader(item.status, item.label, item.count, { virtual: true })
        : renderRow(item.task, { showProject, virtual: true }),
    onClick: handleTaskClick,
  });
}

function renderSortBar() {
  const { by, dir } = store.taskSort;
  const dirLabel =
    by === "due"
      ? dir === "asc"
        ? t("tasks.sortDueAsc")
        : t("tasks.sortDueDesc")
      : dir === "asc"
        ? t("tasks.sortAsc")
        : t("tasks.sortDesc");

  return `
    <div class="sort-bar">
      <span class="sort-ic" aria-hidden="true">${icons.sort}</span>
      <select id="task-sort-select" class="sort-select" aria-label="${t("tasks.sortAria")}">
        <option value="priority" ${by === "priority" ? "selected" : ""}>${t("tasks.sortPriority")}</option>
        <option value="due" ${by === "due" ? "selected" : ""}>${t("tasks.sortDue")}</option>
        <option value="time" ${by === "time" ? "selected" : ""}>${t("tasks.sortTime")}</option>
      </select>
      <button type="button" id="task-sort-dir" class="sort-dir-btn" title="${esc(dirLabel)}" aria-label="${esc(dirLabel)}">${dir === "asc" ? icons.arrowUp : icons.arrowDown}</button>
    </div>
  `;
}

function bindSortBar(container) {
  const select = container.querySelector("#task-sort-select");
  if (select) {
    select.addEventListener("change", () => setTaskSort(select.value));
  }
  const dirBtn = container.querySelector("#task-sort-dir");
  if (dirBtn) {
    dirBtn.addEventListener("click", () => toggleTaskSortDir());
  }
}

export function renderProjectView(container) {
  cleanupVirtualList();
  const project = store.projects.find((p) => p.id === store.activeProjectId);

  if (!project) {
    container.innerHTML = `
      <h1>Alvior</h1>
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
      ${renderSortBar()}
    </div>
    <div class="add">
      <input id="new-task-input" placeholder="${t("tasks.newTaskPlaceholder")}" aria-label="${t("tasks.newTaskPlaceholder")}" autocomplete="off" />
      <button id="new-task-btn" class="pri">${t("common.add")}</button>
    </div>
    <div id="task-list-host"></div>
  `;

  bindSortBar(container);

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

  renderTasksInto(container, container.querySelector("#task-list-host"), sortTasks(store.tasks, store.taskSort), {
    showProject: false,
    emptyText: t("tasks.emptyProject"),
  });
}

export function renderFolderView(container) {
  cleanupVirtualList();
  const folder = store.folders.find((f) => f.id === store.activeFolderId);
  if (!folder) {
    renderProjectView(container);
    return;
  }

  const folderProjects = store.projects.filter((p) => p.folder_id === folder.id);
  const folderIconHtml = `<span class="folder-head-ic" style="color:${esc(folder.color || "var(--mu)")}">${icons.folder}</span>`;

  if (folderProjects.length === 0) {
    container.innerHTML = `
      <div class="page-head">
        <h1>${folderIconHtml} ${esc(folder.name)}</h1>
      </div>
      <p class="m" style="margin-bottom:14px">${t("tasks.emptyFolderNoProjects")}</p>
      <button type="button" id="empty-new-folder-project" class="pri">${t("tasks.newProjectBtn")}</button>
    `;
    container.querySelector("#empty-new-folder-project").addEventListener("click", () => {
      openProjectModal({
        title: t("nav.newProject"),
        initialFolderId: folder.id,
        folders: store.folders,
        onSave: ({ name, color, folderId }) => addProject(name, color, folderId),
      });
    });
    return;
  }

  const activeFilterId = folderProjects.some((p) => p.id === store.folderProjectFilterId)
    ? store.folderProjectFilterId
    : null;
  const visibleTasks =
    activeFilterId != null
      ? store.tasks.filter((item) => item.project_id === activeFilterId)
      : store.tasks;
  const openCount = visibleTasks.filter((item) => item.status !== 3).length;
  const totalMinutes = visibleTasks.reduce((sum, item) => sum + (item.total_minutes || 0), 0);

  const countsByProject = new Map();
  for (const item of store.tasks) {
    countsByProject.set(item.project_id, (countsByProject.get(item.project_id) || 0) + 1);
  }

  const pillsHtml =
    folderProjects.length > 1
      ? `<div class="folder-proj-strip" role="group" aria-label="${t("nav.projects")}">
          <button type="button" class="folder-proj-pill ${activeFilterId == null ? "is-active" : ""}" data-folder-proj-filter="">
            <span>${t("tasks.folderAllProjects")}</span>
            <span class="folder-proj-count">${store.tasks.length}</span>
          </button>
          ${folderProjects
            .map((p) => {
              const isOn = activeFilterId === p.id;
              const cnt = countsByProject.get(p.id) || 0;
              return `
                <button type="button" class="folder-proj-pill ${isOn ? "is-active" : ""}" data-folder-proj-filter="${p.id}">
                  <i class="dot" style="background:${esc(p.color)}"></i>
                  <span>${esc(p.name)}</span>
                  <span class="folder-proj-count">${cnt}</span>
                </button>
              `;
            })
            .join("")}
        </div>`
      : `<div class="folder-proj-strip">
          <span class="folder-proj-pill is-static">
            <i class="dot" style="background:${esc(folderProjects[0].color)}"></i>
            <span>${esc(folderProjects[0].name)}</span>
          </span>
        </div>`;

  const defaultTargetProjectId = activeFilterId ?? folderProjects[0].id;

  container.innerHTML = `
    <div class="page-head">
      <h1>${folderIconHtml} ${esc(folder.name)}</h1>
      <span class="m">${esc(t("tasks.mineSummary", { open: openCount, time: fmtMinutes(totalMinutes) }))}</span>
    </div>
    <div class="list-toolbar">
      ${pillsHtml}
      ${renderSortBar()}
    </div>
    <div class="add add-in-folder">
      ${
        folderProjects.length > 1
          ? `<select id="folder-task-proj" class="add-proj-select" aria-label="${t("tasks.folderTargetProjectAria")}">
              ${folderProjects
                .map(
                  (p) =>
                    `<option value="${p.id}" ${p.id === defaultTargetProjectId ? "selected" : ""}>${esc(p.name)}</option>`
                )
                .join("")}
            </select>`
          : ""
      }
      <input id="new-task-input" placeholder="${t("tasks.newTaskPlaceholder")}" aria-label="${t("tasks.newTaskPlaceholder")}" autocomplete="off" />
      <button type="button" id="new-task-btn" class="pri">${t("common.add")}</button>
    </div>
    <div id="task-list-host"></div>
  `;

  bindSortBar(container);

  container.querySelectorAll("[data-folder-proj-filter]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const raw = btn.dataset.folderProjFilter;
      setFolderProjectFilter(raw ? Number(raw) : null);
    });
  });

  const input = container.querySelector("#new-task-input");
  const projSelect = container.querySelector("#folder-task-proj");
  const submit = async () => {
    const title = input.value.trim();
    if (!title) return;
    const targetProjectId = projSelect ? Number(projSelect.value) : folderProjects[0].id;
    input.value = "";
    await addTask(targetProjectId, title);
    const nextInput = document.getElementById("new-task-input");
    if (nextInput) nextInput.focus();
  };

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit();
  });
  container.querySelector("#new-task-btn").addEventListener("click", submit);

  renderTasksInto(
    container,
    container.querySelector("#task-list-host"),
    sortTasks(visibleTasks, store.taskSort),
    {
      showProject: activeFilterId == null,
      emptyText: activeFilterId == null ? t("tasks.emptyFolder") : t("tasks.emptyProject"),
    }
  );
}

export function renderMyTasksView(container) {
  cleanupVirtualList();
  const openCount = store.tasks.filter((tItem) => tItem.status !== 3).length;
  const totalMinutes = store.tasks.reduce((sum, tItem) => sum + (tItem.total_minutes || 0), 0);
  const scope = store.mineScope || "all";
  const isProjectScope = typeof scope === "string" && scope.startsWith("project:");
  const emptyText = scope !== "all" ? t("tasks.emptyMineFiltered") : t("tasks.emptyMine");

  container.innerHTML = `
    <div class="page-head">
      <h1>${t("nav.mine")}</h1>
      <span class="m">${esc(t("tasks.mineSummary", { open: openCount, time: fmtMinutes(totalMinutes) }))}</span>
    </div>
    <div class="list-toolbar">
      ${renderScopeSelect({ idPrefix: "mine-scope", scope })}
      ${renderSortBar()}
    </div>
    <div id="task-list-host"></div>
  `;

  bindScopeSelect(container, {
    idPrefix: "mine-scope",
    onChange: (nextScope) => setMineScope(nextScope),
  });
  bindSortBar(container);

  renderTasksInto(container, container.querySelector("#task-list-host"), sortTasks(store.tasks, store.taskSort), {
    showProject: !isProjectScope,
    emptyText,
  });
}
