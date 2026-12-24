import {
  addTimeEntry,
  clearActiveTimer,
  createFolder,
  createProject,
  createTask,
  createUser,
  deleteFolder,
  deleteProject,
  deleteTask,
  deleteTimeEntry,
  deleteUser,
  getActiveTimer,
  getTaskById,
  listFolders,
  listMyTasks,
  listProjects,
  listTasksByFolder,
  listTasksByProject,
  listUsers,
  moveProjectToFolder,
  placeProjectInOrder,
  reorderFolders as dbReorderFolders,
  startActiveTimer,
  updateFolder,
  updateProject,
  updateTaskField,
  updateTimeEntry,
} from "../db/client.js";
import { today } from "../utils/format.js";

const SORT_STORAGE_KEY = "alvior-task-sort";
const COLLAPSED_STATUSES_KEY = "alvior-collapsed-statuses";
const VALID_SORT_BY = new Set(["priority", "due", "time"]);

function loadCollapsedStatuses() {
  try {
    const raw = localStorage.getItem(COLLAPSED_STATUSES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.map(Number).filter((s) => s === 1 || s === 2 || s === 3));
      }
    }
    if (localStorage.getItem("alvior-done-collapsed") === "1") {
      return new Set([3]);
    }
  } catch {
    // Ignorar si storage no esta disponible
  }
  return new Set();
}

function loadSavedSort() {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY);
    if (!raw) return { by: "priority", dir: "desc" };
    const parsed = JSON.parse(raw);
    const by = VALID_SORT_BY.has(parsed?.by) ? parsed.by : "priority";
    const dir = parsed?.dir === "asc" || parsed?.dir === "desc" ? parsed.dir : defaultDirFor(by);
    return { by, dir };
  } catch {
    return { by: "priority", dir: "desc" };
  }
}

export function defaultDirFor(by) {
  return by === "due" ? "asc" : "desc";
}

export const store = {
  view: "project", // "project" | "folder" | "mine" | "stats"
  activeProjectId: null,
  activeFolderId: null,
  folderProjectFilterId: null, // null = all projects inside activeFolderId
  mineScope: "all", // "all" | "folder:<id>" | "project:<id>"
  selectedTaskId: null,
  focusedFolderId: null,
  collapsedStatuses: loadCollapsedStatuses(),
  taskSort: loadSavedSort(), // { by: "priority" | "due" | "time", dir: "asc" | "desc" }
  folders: [],
  collapsedFolders: new Set(),
  projects: [],
  users: [],
  tasks: [],
  activeTimer: null,
  timeVersion: 0,
  analyticsFilter: {
    tab: "overview", // "overview" | "gantt" | "week"
    scope: "all", // "all" | "folder:<id>" | "project:<id>"
    dateFrom: "",
    dateTo: "",
    ganttZoom: "month", // "2w" | "month" | "quarter"
    ganttOffsetDays: 0,
    weekOffset: 0,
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
    store.tasks = await listMyTasks(1, store.mineScope);
  } else if (store.view === "folder" && store.activeFolderId) {
    store.tasks = await listTasksByFolder(store.activeFolderId);
  } else if (store.view === "project" && store.activeProjectId) {
    store.tasks = await listTasksByProject(store.activeProjectId);
  } else if (store.view === "stats" && store.selectedTaskId != null) {
    const task = await getTaskById(store.selectedTaskId);
    store.tasks = task ? [task] : [];
    if (!task) store.selectedTaskId = null;
  } else {
    store.tasks = [];
  }
}

export async function initStore() {
  const [folders, projects, users, activeTimer] = await Promise.all([
    listFolders(),
    listProjects(),
    listUsers(),
    getActiveTimer(),
  ]);
  store.folders = folders;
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
  store.activeFolderId = null;
  store.folderProjectFilterId = null;
  store.selectedTaskId = null;
  store.focusedFolderId = null;
  store.tasks = await listTasksByProject(projectId);
  notify();
}

export async function selectFolder(folderId) {
  store.view = "folder";
  store.activeFolderId = folderId;
  store.folderProjectFilterId = null;
  store.selectedTaskId = null;
  store.focusedFolderId = folderId;
  store.tasks = await listTasksByFolder(folderId);
  notify();
}

export function setFolderProjectFilter(projectId) {
  const next = projectId == null ? null : Number(projectId);
  store.folderProjectFilterId = store.folderProjectFilterId === next ? null : next;
  if (store.selectedTaskId != null && store.folderProjectFilterId != null) {
    const sel = store.tasks.find((t) => t.id === store.selectedTaskId);
    if (!sel || sel.project_id !== store.folderProjectFilterId) {
      store.selectedTaskId = null;
    }
  }
  notify();
}

export async function setMineScope(scope) {
  store.mineScope = scope || "all";
  if (store.view === "mine") {
    store.tasks = await listMyTasks(1, store.mineScope);
    if (store.selectedTaskId != null && !store.tasks.some((t) => t.id === store.selectedTaskId)) {
      store.selectedTaskId = null;
    }
  }
  notify();
}

export async function setView(view) {
  store.view = view;
  if (view !== "folder") {
    store.activeFolderId = null;
    store.folderProjectFilterId = null;
  }
  store.selectedTaskId = null;
  store.focusedFolderId = null;
  await refreshCurrentTasks();
  notify();
}

export function setAnalyticsFilter(patch) {
  store.analyticsFilter = { ...store.analyticsFilter, ...patch };
  notify();
}

export function setTaskSort(by, dir = null) {
  const nextBy = VALID_SORT_BY.has(by) ? by : "priority";
  const nextDir = dir === "asc" || dir === "desc" ? dir : defaultDirFor(nextBy);
  store.taskSort = { by: nextBy, dir: nextDir };
  try {
    localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(store.taskSort));
  } catch {
    // Ignorar si storage no esta disponible
  }
  notify();
}

export function toggleTaskSortDir() {
  const nextDir = store.taskSort.dir === "asc" ? "desc" : "asc";
  setTaskSort(store.taskSort.by, nextDir);
}

export function toggleStatusCollapsed(status) {
  const s = Number(status);
  if (s !== 1 && s !== 2 && s !== 3) return;
  if (store.collapsedStatuses.has(s)) {
    store.collapsedStatuses.delete(s);
  } else {
    store.collapsedStatuses.add(s);
  }
  try {
    localStorage.setItem(COLLAPSED_STATUSES_KEY, JSON.stringify([...store.collapsedStatuses]));
  } catch {
    // Ignorar si storage no esta disponible
  }
  notify();
}

export function selectTask(taskId) {
  store.selectedTaskId = taskId;
  if (taskId != null) store.focusedFolderId = null;
  if (taskId == null && store.view === "stats") store.tasks = [];
  notify();
}

export async function openTaskById(taskId) {
  const id = Number(taskId);
  if (!Number.isFinite(id)) return;
  if (store.tasks.some((t) => t.id === id)) {
    selectTask(id);
    return;
  }
  const task = await getTaskById(id);
  if (!task) return;
  store.tasks = [task];
  store.selectedTaskId = id;
  store.focusedFolderId = null;
  notify();
}

export function setFocusedFolder(folderId) {
  if (store.focusedFolderId === folderId) return;
  store.focusedFolderId = folderId;
  notify();
}

export async function openActiveTimerTask() {
  const timer = store.activeTimer;
  if (!timer) return;
  store.view = "project";
  store.activeProjectId = timer.project_id;
  store.focusedFolderId = null;
  store.tasks = await listTasksByProject(timer.project_id);
  store.selectedTaskId = timer.task_id;
  notify();
}

export async function addFolder(name, color) {
  await createFolder(name, color);
  store.folders = await listFolders();
  notify();
}

export async function editFolder(id, data) {
  await updateFolder(id, data);
  store.folders = await listFolders();
  notify();
}

export async function reorderFolder(folderId, targetIndex) {
  const currentIds = store.folders.map((f) => f.id);
  const fromIdx = currentIds.indexOf(folderId);
  if (fromIdx === -1) return;

  const without = currentIds.filter((id) => id !== folderId);
  const clamped = Math.max(0, Math.min(targetIndex, without.length));
  without.splice(clamped, 0, folderId);

  const unchanged = without.every((id, idx) => id === currentIds[idx]);
  if (unchanged) return;

  await dbReorderFolders(without);
  store.folders = await listFolders();
  notify();
}

export async function removeFolder(id) {
  await deleteFolder(id);
  store.collapsedFolders.delete(id);
  if (store.focusedFolderId === id) store.focusedFolderId = null;
  if (store.analyticsFilter.scope === `folder:${id}`) {
    store.analyticsFilter.scope = "all";
  }
  if (store.mineScope === `folder:${id}`) {
    store.mineScope = "all";
  }
  const [folders, projects] = await Promise.all([listFolders(), listProjects()]);
  store.folders = folders;
  store.projects = projects;
  if (store.view === "folder" && store.activeFolderId === id) {
    store.activeFolderId = null;
    store.folderProjectFilterId = null;
    store.selectedTaskId = null;
    if (projects.length > 0) {
      store.view = "project";
      store.activeProjectId = projects[0].id;
    } else {
      store.view = "mine";
    }
  }
  if (store.view === "mine" || store.view === "project" || store.view === "folder") {
    await refreshCurrentTasks();
  }
  notify();
}

export function toggleFolderCollapsed(id) {
  store.focusedFolderId = id;
  if (store.collapsedFolders.has(id)) {
    store.collapsedFolders.delete(id);
  } else {
    store.collapsedFolders.add(id);
  }
  notify();
}

export async function addProject(name, color, folderId = null, sourceId = null) {
  const id = await createProject(name, color, folderId, sourceId);
  store.projects = await listProjects();
  if (folderId) store.collapsedFolders.delete(folderId);
  await selectProject(id);
}

export async function editProject(id, data) {
  await updateProject(id, data);
  store.projects = await listProjects();
  if (store.view === "folder" && store.folderProjectFilterId === id) {
    const updated = store.projects.find((p) => p.id === id);
    if (!updated || updated.folder_id !== store.activeFolderId) {
      store.folderProjectFilterId = null;
    }
  }
  if (store.view === "mine" || store.view === "folder") await refreshCurrentTasks();
  notify();
}

export async function moveProject(id, folderId = null) {
  const project = store.projects.find((p) => p.id === id);
  if (!project || (project.folder_id ?? null) === (folderId ?? null)) return;
  await moveProjectToFolder(id, folderId);
  store.projects = await listProjects();
  if (folderId) store.collapsedFolders.delete(folderId);
  if (store.view === "folder" && store.folderProjectFilterId === id && folderId !== store.activeFolderId) {
    store.folderProjectFilterId = null;
  }
  if (store.view === "folder" || store.view === "mine") await refreshCurrentTasks();
  notify();
}

export async function placeProject(projectId, targetFolderId = null, targetIndex = null) {
  const project = store.projects.find((p) => p.id === projectId);
  if (!project) return;

  const sourceFid = project.folder_id ?? null;
  const destFid = targetFolderId ?? null;

  const currentDestIds = store.projects
    .filter((p) => (p.folder_id ?? null) === destFid)
    .map((p) => p.id);
  const without = currentDestIds.filter((id) => id !== projectId);
  const insertAt =
    targetIndex == null ? without.length : Math.max(0, Math.min(targetIndex, without.length));
  const nextDestIds = [...without.slice(0, insertAt), projectId, ...without.slice(insertAt)];

  const unchanged =
    sourceFid === destFid &&
    nextDestIds.length === currentDestIds.length &&
    nextDestIds.every((id, idx) => id === currentDestIds[idx]);
  if (unchanged) return;

  const sourceRemaining =
    sourceFid !== destFid
      ? store.projects
          .filter((p) => (p.folder_id ?? null) === sourceFid && p.id !== projectId)
          .map((p) => p.id)
      : null;

  await placeProjectInOrder(destFid, nextDestIds, sourceRemaining, projectId);
  store.projects = await listProjects();
  if (destFid != null) store.collapsedFolders.delete(destFid);
  if (store.view === "folder" && store.folderProjectFilterId === projectId && destFid !== store.activeFolderId) {
    store.folderProjectFilterId = null;
  }
  if (store.view === "folder" || store.view === "mine") await refreshCurrentTasks();
  notify();
}

export async function removeProject(id) {
  await deleteProject(id);
  store.projects = await listProjects();
  store.activeTimer = await getActiveTimer();
  if (store.analyticsFilter.scope === `project:${id}`) {
    store.analyticsFilter.scope = "all";
  }
  if (store.mineScope === `project:${id}`) {
    store.mineScope = "all";
  }
  if (store.folderProjectFilterId === id) {
    store.folderProjectFilterId = null;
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

export async function removeUser(id) {
  await deleteUser(id);
  store.users = await listUsers();
  await refreshCurrentTasks();
  notify();
}

export async function reloadAfterRestore() {
  store.view = "project";
  store.activeProjectId = null;
  store.activeFolderId = null;
  store.folderProjectFilterId = null;
  store.mineScope = "all";
  store.selectedTaskId = null;
  store.focusedFolderId = null;
  store.collapsedFolders.clear();
  store.timeVersion += 1;
  store.analyticsFilter = {
    tab: "overview",
    scope: "all",
    dateFrom: "",
    dateTo: "",
    ganttZoom: "month",
    ganttOffsetDays: 0,
    weekOffset: 0,
  };
  await initStore();
}

export async function logTime(taskId, minutes, note = "", wastedMinutes = 0) {
  const mins = Math.round(Number(minutes));
  if (!Number.isFinite(mins) || mins < 1) return;
  const wasted = Math.max(0, Math.min(mins, Math.round(Number(wastedMinutes) || 0)));
  await addTimeEntry({ taskId, userId: 1, minutes: mins, wastedMinutes: wasted, date: today(), note });
  store.timeVersion += 1;
  await refreshCurrentTasks();
  notify();
}

export async function editTimeEntry(entryId, { minutes, wastedMinutes, date, note }) {
  const patch = {};
  if (minutes !== undefined) {
    const mins = Math.round(Number(minutes));
    if (!Number.isFinite(mins) || mins < 1) return;
    patch.minutes = mins;
  }
  if (wastedMinutes !== undefined) {
    const wasted = Math.max(0, Math.round(Number(wastedMinutes) || 0));
    patch.wastedMinutes = patch.minutes !== undefined ? Math.min(patch.minutes, wasted) : wasted;
  }
  if (date !== undefined && date) {
    patch.date = date;
  }
  if (note !== undefined) {
    patch.note = note;
  }
  await updateTimeEntry(entryId, patch);
  store.timeVersion += 1;
  await refreshCurrentTasks();
  notify();
}

export async function removeTimeEntry(entryId) {
  await deleteTimeEntry(entryId);
  store.timeVersion += 1;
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
    wastedMinutes: 0,
    date: today(),
    note: note.trim() || "Timer",
  });
  await clearActiveTimer();
  store.activeTimer = null;
  store.timeVersion += 1;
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
