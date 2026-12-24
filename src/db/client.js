import { invoke } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";
import { t } from "../i18n/index.js";
import { runMigrations } from "./migrations.js";

const EFFECTIVE_MINUTES_SQL = "MAX(0, te.minutes - COALESCE(te.wasted_minutes, 0))";

let dbPromise = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await Database.load("sqlite:alvior.db");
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

export async function closeDb() {
  if (!dbPromise) return;
  try {
    const db = await dbPromise;
    await db.close();
  } finally {
    dbPromise = null;
  }
}

export async function vacuumInto(filePath) {
  const db = await getDb();
  const escaped = String(filePath).replace(/'/g, "''");
  await db.execute(`VACUUM INTO '${escaped}'`);
}

export async function listUsers() {
  const db = await getDb();
  return db.select(`SELECT id, name FROM users ORDER BY CASE WHEN id = 1 THEN 0 ELSE 1 END, name ASC`);
}

export async function createUser(name) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error(t("error.emptyName"));
  const db = await getDb();
  try {
    const res = await db.execute(`INSERT INTO users (name) VALUES ($1)`, [trimmed]);
    return res.lastInsertId;
  } catch (err) {
    if (String(err).includes("UNIQUE")) {
      throw new Error(t("error.duplicateUser", { name: trimmed }));
    }
    throw err;
  }
}

export async function deleteUser(id) {
  if (Number(id) === 1) {
    throw new Error(t("error.primaryUserProtected"));
  }
  const db = await getDb();
  await db.execute(`DELETE FROM users WHERE id = $1`, [id]);
}

export async function listFolders() {
  const db = await getDb();
  return db.select(`SELECT id, name, color, position, created_at FROM folders ORDER BY position ASC, id ASC`);
}

export async function createFolder(name, color = "#64748b") {
  const db = await getDb();
  const rows = await db.select(`SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM folders`);
  const nextPos = rows[0]?.next_pos ?? 0;
  const res = await db.execute(
    `INSERT INTO folders (name, color, position) VALUES ($1, $2, $3)`,
    [name.trim(), color, nextPos]
  );
  return res.lastInsertId;
}

export async function updateFolder(id, { name, color }) {
  const db = await getDb();
  await db.execute(`UPDATE folders SET name = $1, color = $2 WHERE id = $3`, [name.trim(), color, id]);
}

export async function reorderFolders(orderedIds) {
  const db = await getDb();
  for (let i = 0; i < orderedIds.length; i++) {
    await db.execute(`UPDATE folders SET position = $1 WHERE id = $2`, [i, orderedIds[i]]);
  }
}

function normName(name) {
  return String(name ?? "").trim().toLocaleLowerCase();
}

async function assertUniqueProjectName(db, name, folderId, excludeId = null) {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) throw new Error(t("error.emptyName"));
  const key = normName(trimmed);
  const fid = folderId ?? null;
  const siblings =
    fid == null
      ? await db.select(`SELECT id, name FROM projects WHERE folder_id IS NULL`)
      : await db.select(`SELECT id, name FROM projects WHERE folder_id = $1`, [fid]);
  const conflict = siblings.find((p) => p.id !== excludeId && normName(p.name) === key);
  if (conflict) {
    throw new Error(
      fid == null
        ? t("error.duplicateProjectRoot", { name: trimmed })
        : t("error.duplicateProjectFolder", { name: trimmed })
    );
  }
}

export async function deleteFolder(id) {
  const db = await getDb();
  const [rootProjects, folderProjects] = await Promise.all([
    db.select(`SELECT id, name FROM projects WHERE folder_id IS NULL`),
    db.select(`SELECT id, name FROM projects WHERE folder_id = $1 ORDER BY position ASC, id ASC`, [id]),
  ]);

  const taken = new Set(rootProjects.map((p) => normName(p.name)));
  let nextPos = await getNextProjectPosition(db, null);

  for (const fp of folderProjects) {
    let finalName = fp.name;
    if (taken.has(normName(finalName))) {
      let n = 2;
      while (taken.has(normName(`${fp.name} (${n})`))) n++;
      finalName = `${fp.name} (${n})`;
    }
    taken.add(normName(finalName));
    await db.execute(`UPDATE projects SET name = $1, position = $2 WHERE id = $3`, [
      finalName,
      nextPos++,
      fp.id,
    ]);
  }

  await db.execute(`DELETE FROM folders WHERE id = $1`, [id]);
}

export async function listProjects() {
  const db = await getDb();
  return db.select(`SELECT id, name, color, folder_id, position, created_at FROM projects ORDER BY position ASC, id ASC`);
}

async function getNextProjectPosition(db, folderId) {
  const rows =
    folderId == null
      ? await db.select(`SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM projects WHERE folder_id IS NULL`)
      : await db.select(
          `SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM projects WHERE folder_id = $1`,
          [folderId]
        );
  return rows[0]?.next_pos ?? 0;
}

export async function createProject(name, color, folderId = null, sourceId = null) {
  const db = await getDb();
  const fid = folderId ?? null;
  await assertUniqueProjectName(db, name, fid);
  if (sourceId != null) {
    return invoke("duplicate_project", { sourceId, name: name.trim(), color, folderId: fid });
  }
  const nextPos = await getNextProjectPosition(db, fid);
  const res = await db.execute(
    `INSERT INTO projects (name, color, folder_id, position) VALUES ($1, $2, $3, $4)`,
    [name.trim(), color, fid, nextPos]
  );
  return res.lastInsertId;
}

export async function updateProject(id, { name, color, folderId = null }) {
  const db = await getDb();
  const fid = folderId ?? null;
  await assertUniqueProjectName(db, name, fid, id);
  const current = await db.select(`SELECT folder_id FROM projects WHERE id = $1`, [id]);
  const prevFid = current[0]?.folder_id ?? null;
  if (prevFid !== fid) {
    const nextPos = await getNextProjectPosition(db, fid);
    await db.execute(
      `UPDATE projects SET name = $1, color = $2, folder_id = $3, position = $4 WHERE id = $5`,
      [name.trim(), color, fid, nextPos, id]
    );
  } else {
    await db.execute(
      `UPDATE projects SET name = $1, color = $2, folder_id = $3 WHERE id = $4`,
      [name.trim(), color, fid, id]
    );
  }
}

export async function moveProjectToFolder(id, folderId = null) {
  const db = await getDb();
  const fid = folderId ?? null;
  const rows = await db.select(`SELECT name, folder_id FROM projects WHERE id = $1`, [id]);
  if (rows.length === 0) return;
  if ((rows[0].folder_id ?? null) !== fid) {
    await assertUniqueProjectName(db, rows[0].name, fid, id);
  }
  const nextPos = await getNextProjectPosition(db, fid);
  await db.execute(`UPDATE projects SET folder_id = $1, position = $2 WHERE id = $3`, [fid, nextPos, id]);
}

export async function placeProjectInOrder(targetFolderId, orderedTargetIds, sourceOrderedIds = null, movedProjectId = null) {
  const db = await getDb();
  const fid = targetFolderId ?? null;
  if (movedProjectId != null) {
    const rows = await db.select(`SELECT name, folder_id FROM projects WHERE id = $1`, [movedProjectId]);
    if (rows.length > 0 && (rows[0].folder_id ?? null) !== fid) {
      await assertUniqueProjectName(db, rows[0].name, fid, movedProjectId);
    }
  }
  for (let i = 0; i < orderedTargetIds.length; i++) {
    await db.execute(
      `UPDATE projects SET folder_id = $1, position = $2 WHERE id = $3`,
      [fid, i, orderedTargetIds[i]]
    );
  }
  if (Array.isArray(sourceOrderedIds)) {
    for (let i = 0; i < sourceOrderedIds.length; i++) {
      await db.execute(`UPDATE projects SET position = $1 WHERE id = $2`, [i, sourceOrderedIds[i]]);
    }
  }
}

export async function deleteProject(id) {
  const db = await getDb();
  await db.execute(`DELETE FROM projects WHERE id = $1`, [id]);
}

export async function listTasksByProject(projectId) {
  const db = await getDb();
  return db.select(
    `SELECT t.id, t.project_id, t.title, t.description, t.status, t.priority,
            t.assignee_id, t.start_date, t.due_date, t.position, t.created_at,
            u.name AS assignee_name,
            COALESCE((SELECT SUM(${EFFECTIVE_MINUTES_SQL}) FROM time_entries te WHERE te.task_id = t.id), 0) AS total_minutes
     FROM tasks t
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.project_id = $1
     ORDER BY t.status ASC, t.position ASC, t.id DESC`,
    [projectId]
  );
}

export async function listTasksByFolder(folderId) {
  const db = await getDb();
  return db.select(
    `SELECT t.id, t.project_id, t.title, t.description, t.status, t.priority,
            t.assignee_id, t.start_date, t.due_date, t.position, t.created_at,
            u.name AS assignee_name,
            p.name AS project_name,
            p.color AS project_color,
            COALESCE((SELECT SUM(${EFFECTIVE_MINUTES_SQL}) FROM time_entries te WHERE te.task_id = t.id), 0) AS total_minutes
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE p.folder_id = $1
     ORDER BY t.status ASC, p.position ASC, t.position ASC, t.id DESC`,
    [folderId]
  );
}

export async function getTaskById(taskId) {
  const db = await getDb();
  const rows = await db.select(
    `SELECT t.id, t.project_id, t.title, t.description, t.status, t.priority,
            t.assignee_id, t.start_date, t.due_date, t.position, t.created_at,
            u.name AS assignee_name,
            p.name AS project_name,
            p.color AS project_color,
            COALESCE((SELECT SUM(${EFFECTIVE_MINUTES_SQL}) FROM time_entries te WHERE te.task_id = t.id), 0) AS total_minutes
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.id = $1`,
    [taskId]
  );
  return rows[0] ?? null;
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
  const allowed = new Set([
    "title",
    "description",
    "status",
    "priority",
    "assignee_id",
    "start_date",
    "due_date",
    "position",
  ]);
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

export async function listTimeEntries(taskId) {
  const db = await getDb();
  return db.select(
    `SELECT te.id, te.task_id, te.user_id, te.minutes,
            COALESCE(te.wasted_minutes, 0) AS wasted_minutes,
            te.date, te.note, u.name AS user_name
     FROM time_entries te
     LEFT JOIN users u ON u.id = te.user_id
     WHERE te.task_id = $1
     ORDER BY te.date DESC, te.id DESC`,
    [taskId]
  );
}

export async function addTimeEntry({ taskId, userId = 1, minutes, wastedMinutes = 0, date, note = "" }) {
  const db = await getDb();
  const totalMins = Math.max(1, Math.round(Number(minutes)));
  const wasted = Math.max(0, Math.min(totalMins, Math.round(Number(wastedMinutes) || 0)));
  const res = await db.execute(
    `INSERT INTO time_entries (task_id, user_id, minutes, wasted_minutes, date, note)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [taskId, userId, totalMins, wasted, date, note.trim()]
  );
  return res.lastInsertId;
}

export async function updateTimeEntry(id, { minutes, wastedMinutes, date, note }) {
  const db = await getDb();
  const sets = [];
  const params = [];
  const hasMinutes = minutes !== undefined;
  const hasWasted = wastedMinutes !== undefined;
  let totalMins = null;

  if (hasMinutes) {
    totalMins = Math.max(1, Math.round(Number(minutes)));
    params.push(totalMins);
    sets.push(`minutes = $${params.length}`);
    if (!hasWasted) {
      sets.push(`wasted_minutes = MIN(COALESCE(wasted_minutes, 0), $${params.length})`);
    }
  }
  if (hasWasted) {
    const rawWasted = Math.max(0, Math.round(Number(wastedMinutes) || 0));
    if (totalMins !== null) {
      params.push(Math.min(totalMins, rawWasted));
      sets.push(`wasted_minutes = $${params.length}`);
    } else {
      params.push(rawWasted);
      sets.push(`wasted_minutes = MIN($${params.length}, minutes)`);
    }
  }
  if (date !== undefined) {
    params.push(date);
    sets.push(`date = $${params.length}`);
  }
  if (note !== undefined) {
    params.push(String(note).trim());
    sets.push(`note = $${params.length}`);
  }
  if (sets.length === 0) return;
  params.push(id);
  await db.execute(
    `UPDATE time_entries SET ${sets.join(", ")} WHERE id = $${params.length}`,
    params
  );
}

export async function deleteTimeEntry(id) {
  const db = await getDb();
  await db.execute(`DELETE FROM time_entries WHERE id = $1`, [id]);
}

export async function getActiveTimer() {
  const db = await getDb();
  const rows = await db.select(
    `SELECT a.task_id, a.user_id, a.started_at, t.title AS task_title, t.project_id
     FROM active_timer a
     JOIN tasks t ON t.id = a.task_id
     WHERE a.id = 1`
  );
  return rows[0] ?? null;
}

export async function startActiveTimer(taskId, userId = 1) {
  const db = await getDb();
  const startedAt = new Date().toISOString();
  await db.execute(
    `INSERT OR REPLACE INTO active_timer (id, task_id, user_id, started_at)
     VALUES (1, $1, $2, $3)`,
    [taskId, userId, startedAt]
  );
  return getActiveTimer();
}

export async function clearActiveTimer() {
  const db = await getDb();
  await db.execute(`DELETE FROM active_timer WHERE id = 1`);
}

export async function listMyTasks(userId = 1, scope = "all") {
  const db = await getDb();
  const { type, id } = parseScopeFilter(scope);
  const where = ["t.assignee_id = $1"];
  const params = [userId];

  if (type === "project") {
    params.push(id);
    where.push(`t.project_id = $${params.length}`);
  } else if (type === "folder") {
    params.push(id);
    where.push(`p.folder_id = $${params.length}`);
  }

  return db.select(
    `SELECT t.id, t.project_id, t.title, t.description, t.status, t.priority,
            t.assignee_id, t.start_date, t.due_date, t.position, t.created_at,
            u.name AS assignee_name,
            p.name AS project_name,
            p.color AS project_color,
            COALESCE((SELECT SUM(${EFFECTIVE_MINUTES_SQL}) FROM time_entries te WHERE te.task_id = t.id), 0) AS total_minutes
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE ${where.join(" AND ")}
     ORDER BY t.status ASC, t.due_date IS NULL ASC, t.due_date ASC, t.id DESC`,
    params
  );
}

export async function getAnalytics({ scope = "all", dateFrom = "", dateTo = "" } = {}) {
  const db = await getDb();
  let filterType = "all"; // "all" | "project" | "folder"
  let filterId = null;

  if (typeof scope === "string" && scope.startsWith("project:")) {
    filterType = "project";
    filterId = Number(scope.slice(8));
  } else if (typeof scope === "string" && scope.startsWith("folder:")) {
    filterType = "folder";
    filterId = Number(scope.slice(7));
  }

  // Condiciones dinamicas para consultas basadas en time_entries + tasks + projects
  const teWhere = [];
  const teParams = [];
  if (filterType === "project") {
    teParams.push(filterId);
    teWhere.push(`t.project_id = $${teParams.length}`);
  } else if (filterType === "folder") {
    teParams.push(filterId);
    teWhere.push(`p.folder_id = $${teParams.length}`);
  }
  if (dateFrom) {
    teParams.push(dateFrom);
    teWhere.push(`te.date >= $${teParams.length}`);
  }
  if (dateTo) {
    teParams.push(dateTo);
    teWhere.push(`te.date <= $${teParams.length}`);
  }
  const teWhereSql = teWhere.length ? `WHERE ${teWhere.join(" AND ")}` : "";

  // 1. Horas por proyecto (GROUP BY en SQL)
  const projJoinConds = ["te.task_id = t.id"];
  const projParams = [];
  if (dateFrom) {
    projParams.push(dateFrom);
    projJoinConds.push(`te.date >= $${projParams.length}`);
  }
  if (dateTo) {
    projParams.push(dateTo);
    projJoinConds.push(`te.date <= $${projParams.length}`);
  }
  let projWhereSql = "";
  if (filterType === "project") {
    projParams.push(filterId);
    projWhereSql = `WHERE p.id = $${projParams.length}`;
  } else if (filterType === "folder") {
    projParams.push(filterId);
    projWhereSql = `WHERE p.folder_id = $${projParams.length}`;
  }

  const byProjectPromise = db.select(
    `SELECT p.id, p.name, p.color, COALESCE(SUM(${EFFECTIVE_MINUTES_SQL}), 0) AS minutes
     FROM projects p
     LEFT JOIN tasks t ON t.project_id = p.id
     LEFT JOIN time_entries te ON ${projJoinConds.join(" AND ")}
     ${projWhereSql}
     GROUP BY p.id, p.name, p.color
     ORDER BY minutes DESC, p.name ASC`,
    projParams
  );

  // 2. Horas efectivas por persona (GROUP BY en SQL)
  const byUserPromise = db.select(
    `SELECT u.name AS name, SUM(${EFFECTIVE_MINUTES_SQL}) AS minutes
     FROM time_entries te
     JOIN tasks t ON t.id = te.task_id
     JOIN projects p ON p.id = t.project_id
     LEFT JOIN users u ON u.id = te.user_id
     ${teWhereSql}
     GROUP BY te.user_id, u.name
     HAVING SUM(${EFFECTIVE_MINUTES_SQL}) > 0
     ORDER BY minutes DESC, name ASC`,
    teParams
  );

  // 3. Tareas por estado (GROUP BY en SQL)
  const statusParams = filterType === "all" ? [] : [filterId];
  const statusWhereSql =
    filterType === "project"
      ? "WHERE t.project_id = $1"
      : filterType === "folder"
        ? "WHERE p.folder_id = $1"
        : "";
  const byStatusPromise = db.select(
    `SELECT t.status, COUNT(*) AS count
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     ${statusWhereSql}
     GROUP BY t.status
     ORDER BY t.status ASC`,
    statusParams
  );

  // 4. Tareas con mas tiempo efectivo (GROUP BY en SQL)
  const topTasksPromise = db.select(
    `SELECT t.id, t.title, p.name AS project_name, p.color AS project_color, SUM(${EFFECTIVE_MINUTES_SQL}) AS minutes
     FROM time_entries te
     JOIN tasks t ON t.id = te.task_id
     JOIN projects p ON p.id = t.project_id
     ${teWhereSql}
     GROUP BY t.id, t.title, p.name, p.color
     HAVING SUM(${EFFECTIVE_MINUTES_SQL}) > 0
     ORDER BY minutes DESC, t.id DESC
     LIMIT 8`,
    teParams
  );

  const [byProject, byUser, byStatus, topTasks] = await Promise.all([
    byProjectPromise,
    byUserPromise,
    byStatusPromise,
    topTasksPromise,
  ]);

  return { byProject, byUser, byStatus, topTasks };
}

function parseScopeFilter(scope) {
  if (typeof scope === "string" && scope.startsWith("project:")) {
    return { type: "project", id: Number(scope.slice(8)) };
  }
  if (typeof scope === "string" && scope.startsWith("folder:")) {
    return { type: "folder", id: Number(scope.slice(7)) };
  }
  return { type: "all", id: null };
}

export async function getGanttTasks({ scope = "all" } = {}) {
  const db = await getDb();
  const { type, id } = parseScopeFilter(scope);
  const where = ["t.status IN (1, 2)"];
  const params = [];

  if (type === "project") {
    params.push(id);
    where.push(`t.project_id = $${params.length}`);
  } else if (type === "folder") {
    params.push(id);
    where.push(`p.folder_id = $${params.length}`);
  }

  return db.select(
    `SELECT t.id, t.project_id, t.title, t.status, t.priority,
            t.start_date, t.due_date, t.created_at, t.assignee_id,
            u.name AS assignee_name,
            p.name AS project_name, p.color AS project_color,
            COALESCE((SELECT SUM(${EFFECTIVE_MINUTES_SQL}) FROM time_entries te WHERE te.task_id = t.id), 0) AS total_minutes
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE ${where.join(" AND ")}
     ORDER BY CASE WHEN t.status = 2 THEN 0 ELSE 1 END,
              t.due_date IS NULL ASC,
              t.due_date ASC,
              t.priority DESC,
              t.id DESC`,
    params
  );
}

export async function getWeeklyTimeEntries({ scope = "all", weekStart, weekEnd } = {}) {
  const db = await getDb();
  const { type, id } = parseScopeFilter(scope);
  const where = ["te.date >= $1", "te.date <= $2"];
  const params = [weekStart, weekEnd];

  if (type === "project") {
    params.push(id);
    where.push(`t.project_id = $${params.length}`);
  } else if (type === "folder") {
    params.push(id);
    where.push(`p.folder_id = $${params.length}`);
  }

  return db.select(
    `SELECT te.id, te.task_id, te.date, te.minutes,
            COALESCE(te.wasted_minutes, 0) AS wasted_minutes,
            te.note,
            u.name AS user_name,
            t.title AS task_title, t.status AS task_status, t.project_id,
            p.name AS project_name, p.color AS project_color
     FROM time_entries te
     JOIN tasks t ON t.id = te.task_id
     JOIN projects p ON p.id = t.project_id
     LEFT JOIN users u ON u.id = te.user_id
     WHERE ${where.join(" AND ")}
     ORDER BY te.date ASC, te.id ASC`,
    params
  );
}
