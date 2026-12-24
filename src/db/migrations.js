const MIGRATIONS = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE
      )`,
      `INSERT OR IGNORE INTO users (id, name) VALUES (1, 'Yo')`,
      `CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#5b5bd6',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status INTEGER NOT NULL DEFAULT 1,
        priority INTEGER NOT NULL DEFAULT 0,
        assignee_id INTEGER,
        due_date TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL,
        user_id INTEGER,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL,
        filename TEXT NOT NULL,
        path TEXT NOT NULL,
        size INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS time_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL,
        user_id INTEGER,
        minutes INTEGER NOT NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS active_timer (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        task_id INTEGER NOT NULL,
        user_id INTEGER,
        started_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id)`,
      `CREATE INDEX IF NOT EXISTS idx_tasks_assignee_id ON tasks(assignee_id)`,
      `CREATE INDEX IF NOT EXISTS idx_time_entries_task_id ON time_entries(task_id)`,
      `CREATE INDEX IF NOT EXISTS idx_time_entries_date ON time_entries(date)`,
    ],
  },
  {
    version: 2,
    statements: [
      // Desplaza prioridades previas (1=Baja, 2=Media, 3=Alta) -> (2=Baja, 3=Media, 4=Alta)
      // para incorporar 1=Muy baja y 5=Urgente sin alterar tareas existentes.
      `UPDATE tasks SET priority = priority + 1 WHERE priority IN (1, 2, 3)`,
    ],
  },
  {
    version: 3,
    statements: [
      `CREATE TABLE IF NOT EXISTS folders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `ALTER TABLE projects ADD COLUMN folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL`,
      `CREATE INDEX IF NOT EXISTS idx_projects_folder_id ON projects(folder_id)`,
    ],
  },
  {
    version: 4,
    statements: [
      `ALTER TABLE folders ADD COLUMN color TEXT NOT NULL DEFAULT '#64748b'`,
    ],
  },
  {
    version: 5,
    statements: [
      `ALTER TABLE folders ADD COLUMN position INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE projects ADD COLUMN position INTEGER NOT NULL DEFAULT 0`,
      `UPDATE folders SET position = (
        SELECT COUNT(*) FROM folders f2
        WHERE f2.name < folders.name OR (f2.name = folders.name AND f2.id < folders.id)
      )`,
      `UPDATE projects SET position = (
        SELECT COUNT(*) FROM projects p2
        WHERE COALESCE(p2.folder_id, -1) = COALESCE(projects.folder_id, -1) AND p2.id < projects.id
      )`,
    ],
  },
  {
    version: 6,
    statements: [
      `ALTER TABLE tasks ADD COLUMN start_date TEXT`,
    ],
  },
  {
    version: 7,
    statements: [
      `ALTER TABLE time_entries ADD COLUMN wasted_minutes INTEGER NOT NULL DEFAULT 0`,
    ],
  },
];

export async function runMigrations(db) {
  await db.execute(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  );

  const rows = await db.select(`SELECT version FROM schema_migrations`);
  const applied = new Set(rows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    for (const sql of migration.statements) {
      await db.execute(sql);
    }
    await db.execute(`INSERT INTO schema_migrations (version) VALUES ($1)`, [migration.version]);
  }
}
