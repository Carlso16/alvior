import {
  createProject,
  createTask,
  createUser,
  deleteProject,
  deleteTask,
  listProjects,
  listTasksByProject,
  listUsers,
  updateProject,
  updateTaskField,
} from "../db/client.js";

export const store = {
  view: "project", // "project" | "mine" | "stats"
  activeProjectId: null,
  selectedTaskId: null,
  projects: [],
  users: [],
  tasks: [],
  listeners: new Set(),
};

export function subscribe(fn) {
  store.listeners.add(fn);
  return () => store.listeners.delete(fn);
}

export function notify() {
  for (const fn of store.listeners) fn(store);
}

export async function initStore() {
  const [projects, users] = await Promise.all([listProjects(), listUsers()]);
  store.projects = projects;
  store.users = users;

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

export function setView(view) {
  store.view = view;
  store.selectedTaskId = null;
  notify();
}

export function selectTask(taskId) {
  store.selectedTaskId = taskId;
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
  notify();
}

export async function removeProject(id) {
  await deleteProject(id);
  store.projects = await listProjects();
  if (store.activeProjectId === id) {
    store.activeProjectId = store.projects[0]?.id ?? null;
    store.selectedTaskId = null;
    store.tasks = store.activeProjectId ? await listTasksByProject(store.activeProjectId) : [];
  }
  notify();
}

export async function addTask(projectId, title) {
  await createTask({ projectId, title, assigneeId: 1 });
  store.tasks = await listTasksByProject(projectId);
  notify();
}

export async function cycleTaskStatus(taskId) {
  const task = store.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nextStatus = (task.status % 3) + 1;
  await updateTaskField(taskId, "status", nextStatus);
  store.tasks = await listTasksByProject(task.project_id);
  notify();
}

export async function patchTask(taskId, field, value) {
  const task = store.tasks.find((t) => t.id === taskId);
  if (!task) return;
  await updateTaskField(taskId, field, value);
  store.tasks = await listTasksByProject(task.project_id);
  notify();
}

export async function removeTask(taskId) {
  const task = store.tasks.find((t) => t.id === taskId);
  if (!task) return;
  await deleteTask(taskId);
  if (store.selectedTaskId === taskId) store.selectedTaskId = null;
  store.tasks = await listTasksByProject(task.project_id);
  notify();
}

export async function addUser(name) {
  const id = await createUser(name);
  store.users = await listUsers();
  notify();
  return id;
}
