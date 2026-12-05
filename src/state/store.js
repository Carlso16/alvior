import {
  addTimeEntry,
  clearActiveTimer,
  createProject,
  createTask,
  createUser,
  deleteProject,
  deleteTask,
  deleteTimeEntry,
  getActiveTimer,
  listMyTasks,
  listProjects,
  listTasksByProject,
  listUsers,
  startActiveTimer,
  updateProject,
  updateTaskField,
} from "../db/client.js";
import { today } from "../utils/format.js";

export const store = {
  view: "project", // "project" | "mine" | "stats"
  activeProjectId: null,
  selectedTaskId: null,
  projects: [],
  users: [],
  tasks: [],
  activeTimer: null,
  analyticsFilter: {
    projectId: "all",
    dateFrom: "",
    dateTo: "",
  },
  listeners: new Set(),
};

export function subscribe(fn) {
  store.listeners.add(fn);
  return () => store.listeners.delete(fn);
}

export function notify() {
  for (const fn of store.listeners) fn(store);
}

async function refreshCurrentTasks() {
  if (store.view === "mine") {
    store.tasks = await listMyTasks(1);
  } else if (store.view === "project" && store.activeProjectId) {
    store.tasks = await listTasksByProject(store.activeProjectId);
  } else {
    store.tasks = [];
  }
}

export async function initStore() {
  const [projects, users, activeTimer] = await Promise.all([
    listProjects(),
    listUsers(),
    getActiveTimer(),
  ]);
  store.projects = projects;
  store.users = users;
  store.activeTimer = activeTimer;

  if (projects.length > 0) {
    store.activeProjectId = projects[0].id;
    store.tasks = await listTasksByProject(store.activeProjectId);
  }
  notify();
}

export async function selectProject(projectId) {
  store.view = "project";
  store.activeProjectId = projectId;
  store.selectedTaskId = null;
  store.tasks = await listTasksByProject(projectId);
  notify();
}

export async function setView(view) {
  store.view = view;
  store.selectedTaskId = null;
  await refreshCurrentTasks();
  notify();
}

export function setAnalyticsFilter(patch) {
  store.analyticsFilter = { ...store.analyticsFilter, ...patch };
  notify();
}

export function selectTask(taskId) {
  store.selectedTaskId = taskId;
  notify();
}

export async function openActiveTimerTask() {
  const timer = store.activeTimer;
  if (!timer) return;
  store.view = "project";
  store.activeProjectId = timer.project_id;
  store.tasks = await listTasksByProject(timer.project_id);
  store.selectedTaskId = timer.task_id;
  notify();
}

export async function addProject(name, color) {
  const id = await createProject(name, color);
  store.projects = await listProjects();
  await selectProject(id);
}

export async function editProject(id, data) {
  await updateProject(id, data);
  store.projects = await listProjects();
  if (store.view === "mine") await refreshCurrentTasks();
  notify();
}

export async function removeProject(id) {
  await deleteProject(id);
  store.projects = await listProjects();
  store.activeTimer = await getActiveTimer();
  if (store.analyticsFilter.projectId === String(id)) {
    store.analyticsFilter.projectId = "all";
  }
  if (store.activeProjectId === id) {
    store.activeProjectId = store.projects[0]?.id ?? null;
    store.selectedTaskId = null;
  }
  await refreshCurrentTasks();
  notify();
}

export async function addTask(projectId, title) {
  await createTask({ projectId, title, assigneeId: 1 });
  await refreshCurrentTasks();
  notify();
}

export async function cycleTaskStatus(taskId) {
  const task = store.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nextStatus = (task.status % 3) + 1;
  await updateTaskField(taskId, "status", nextStatus);
  await refreshCurrentTasks();
  notify();
}

export async function patchTask(taskId, field, value) {
  const task = store.tasks.find((t) => t.id === taskId);
  if (!task) return;
  await updateTaskField(taskId, field, value);
  await refreshCurrentTasks();
  if (store.view === "mine" && field === "assignee_id" && value !== 1 && store.selectedTaskId === taskId) {
    store.selectedTaskId = null;
  }
  if (field === "title" && store.activeTimer?.task_id === taskId) {
    store.activeTimer = await getActiveTimer();
  }
  notify();
}

export async function removeTask(taskId) {
  const task = store.tasks.find((t) => t.id === taskId);
  if (!task) return;
  await deleteTask(taskId);
  if (store.selectedTaskId === taskId) store.selectedTaskId = null;
  if (store.activeTimer?.task_id === taskId) {
    store.activeTimer = null;
  }
  await refreshCurrentTasks();
  notify();
}

export async function addUser(name) {
  const id = await createUser(name);
  store.users = await listUsers();
  notify();
  return id;
}

export async function logTime(taskId, minutes, note = "") {
  const mins = Math.round(Number(minutes));
  if (!Number.isFinite(mins) || mins < 1) return;
  await addTimeEntry({ taskId, userId: 1, minutes: mins, date: today(), note });
  await refreshCurrentTasks();
  notify();
}

export async function removeTimeEntry(entryId) {
  await deleteTimeEntry(entryId);
  await refreshCurrentTasks();
  notify();
}

async function persistStopTimer(note = "Timer") {
  const current = store.activeTimer;
  if (!current) return;
  const elapsedMs = Math.max(0, Date.now() - Date.parse(current.started_at));
  const minutes = Math.max(1, Math.round(elapsedMs / 60000));
  await addTimeEntry({
    taskId: current.task_id,
    userId: current.user_id ?? 1,
    minutes,
    date: today(),
    note: note.trim() || "Timer",
  });
  await clearActiveTimer();
  store.activeTimer = null;
}

export async function stopActiveTimer(note = "Timer") {
  if (!store.activeTimer) return;
  await persistStopTimer(note);
  await refreshCurrentTasks();
  notify();
}

export async function toggleTimer(taskId, note = "") {
  if (store.activeTimer?.task_id === taskId) {
    await persistStopTimer(note || "Timer");
  } else {
    if (store.activeTimer) {
      await persistStopTimer("Timer");
    }
    store.activeTimer = await startActiveTimer(taskId, 1);
  }
  await refreshCurrentTasks();
  notify();
}
