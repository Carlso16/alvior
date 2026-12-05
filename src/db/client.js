import Database from "@tauri-apps/plugin-sql";
import { runMigrations } from "./migrations.js";

let dbPromise = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await Database.load("sqlite:taskflow.db");
      await db.execute("PRAGMA busy_timeout = 5000");
      await db.execute("PRAGMA journal_mode = WAL");
      await db.execute("PRAGMA foreign_keys = ON");
      await runMigrations(db);
      return db;
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function listUsers() {
  const db = await getDb();
  return db.select(`SELECT id, name FROM users ORDER BY CASE WHEN id = 1 THEN 0 ELSE 1 END, name ASC`);
}

export async function createUser(name) {
  const db = await getDb();
  const res = await db.execute(`INSERT INTO users (name) VALUES ($1)`, [name.trim()]);
  return res.lastInsertId;
}

export async function listProjects() {
  const db = await getDb();
  return db.select(`SELECT id, name, color, created_at FROM projects ORDER BY id ASC`);
}

export async function createProject(name, color) {
  const db = await getDb();
  const res = await db.execute(`INSERT INTO projects (name, color) VALUES ($1, $2)`, [name.trim(), color]);
  return res.lastInsertId;
}

export async function updateProject(id, { name, color }) {
  const db = await getDb();
  await db.execute(`UPDATE projects SET name = $1, color = $2 WHERE id = $3`, [name.trim(), color, id]);
}

export async function deleteProject(id) {
  const db = await getDb();
  await db.execute(`DELETE FROM projects WHERE id = $1`, [id]);
}

export async function listTasksByProject(projectId) {
  const db = await getDb();
  return db.select(
    `SELECT t.id, t.project_id, t.title, t.description, t.status, t.priority,
            t.assignee_id, t.due_date, t.position, t.created_at,
            u.name AS assignee_name
     FROM tasks t
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.project_id = $1
     ORDER BY t.status ASC, t.position ASC, t.id DESC`,
    [projectId]
  );
}

export async function createTask({ projectId, title, assigneeId = 1 }) {
  const db = await getDb();
  const res = await db.execute(
    `INSERT INTO tasks (project_id, title, status, priority, assignee_id)
     VALUES ($1, $2, 1, 0, $3)`,
    [projectId, title.trim(), assigneeId]
  );
  return res.lastInsertId;
}

export async function updateTaskField(id, field, value) {
  const allowed = new Set(["title", "description", "status", "priority", "assignee_id", "due_date", "position"]);
  if (!allowed.has(field)) throw new Error(`Campo no permitido: ${field}`);
  const db = await getDb();
  await db.execute(`UPDATE tasks SET ${field} = $1 WHERE id = $2`, [value, id]);
}

export async function deleteTask(id) {
  const db = await getDb();
  await db.execute(`DELETE FROM tasks WHERE id = $1`, [id]);
}

export async function listComments(taskId) {
  const db = await getDb();
  return db.select(
    `SELECT c.id, c.task_id, c.user_id, c.body, c.created_at, u.name AS user_name
     FROM comments c
     LEFT JOIN users u ON u.id = c.user_id
     WHERE c.task_id = $1
     ORDER BY c.id ASC`,
    [taskId]
  );
}

export async function addComment(taskId, body, userId = 1) {
  const db = await getDb();
  const res = await db.execute(
    `INSERT INTO comments (task_id, user_id, body) VALUES ($1, $2, $3)`,
    [taskId, userId, body.trim()]
  );
  return res.lastInsertId;
}

export async function deleteComment(id) {
  const db = await getDb();
  await db.execute(`DELETE FROM comments WHERE id = $1`, [id]);
}

export async function listAttachments(taskId) {
  const db = await getDb();
  return db.select(
    `SELECT id, task_id, filename, path, size, created_at
     FROM attachments
     WHERE task_id = $1
     ORDER BY id DESC`,
    [taskId]
  );
}

export async function addAttachment({ taskId, filename, path, size }) {
  const db = await getDb();
  const res = await db.execute(
    `INSERT INTO attachments (task_id, filename, path, size) VALUES ($1, $2, $3, $4)`,
    [taskId, filename, path, size]
  );
  return res.lastInsertId;
}

export async function deleteAttachment(id) {
  const db = await getDb();
  await db.execute(`DELETE FROM attachments WHERE id = $1`, [id]);
}
