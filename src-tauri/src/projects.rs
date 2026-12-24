use sqlx::SqlitePool;
use tauri_plugin_sql::{DbInstances, DbPool};

#[tauri::command]
pub async fn duplicate_project(
    databases: tauri::State<'_, DbInstances>,
    source_id: i64,
    name: String,
    color: String,
    folder_id: Option<i64>,
) -> Result<i64, String> {
    let instances = databases.0.read().await;
    let DbPool::Sqlite(pool) = instances.get("sqlite:alvior.db").ok_or("Database closed")?;
    copy_project(pool, source_id, &name, &color, folder_id)
        .await
        .map_err(|err| err.to_string())
}

async fn copy_project(
    pool: &SqlitePool,
    source_id: i64,
    name: &str,
    color: &str,
    folder_id: Option<i64>,
) -> Result<i64, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let id = sqlx::query_scalar::<_, i64>(
        "INSERT INTO projects (name, color, folder_id, position)
         SELECT ?1, ?2, ?3, (SELECT COALESCE(MAX(position), -1) + 1 FROM projects WHERE folder_id IS ?3)
         FROM projects WHERE id = ?4 RETURNING id",
    )
    .bind(name)
    .bind(color)
    .bind(folder_id)
    .bind(source_id)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO tasks (project_id, title, description, status, priority, assignee_id,
                            start_date, due_date, position)
         SELECT ?, title, description, status, priority, assignee_id, start_date, due_date, position
         FROM tasks WHERE project_id = ? ORDER BY position, id",
    )
    .bind(id)
    .bind(source_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duplicate_projects_in_memory() {
        tauri::async_runtime::block_on(async {
            let pool = sqlx::sqlite::SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::raw_sql(
                "CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT, color TEXT, folder_id INTEGER, position INTEGER);
                 CREATE TABLE tasks (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, description TEXT,
                    status INTEGER, priority INTEGER, assignee_id INTEGER, start_date TEXT, due_date TEXT, position INTEGER);
                 INSERT INTO projects VALUES (1, 'Original', 'blue', NULL, 5), (2, 'Empty', 'red', 7, 1);
                 INSERT INTO tasks VALUES (1, 1, 'Task', 'Notes', 3, 5, 2, '2026-01-01', '2026-01-02', 4);",
            )
            .execute(&pool).await.unwrap();

            let copy = copy_project(&pool, 1, "Copy", "green", Some(7))
                .await
                .unwrap();
            let row = sqlx::query_as::<_, (String, i64, i64, String, i64, i64)>(
                "SELECT p.color, p.folder_id, p.position, t.description, t.status, t.position
                 FROM projects p JOIN tasks t ON t.project_id = p.id WHERE p.id = ? AND t.id <> 1",
            )
            .bind(copy)
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(row, ("green".into(), 7, 2, "Notes".into(), 3, 4));

            let empty = copy_project(&pool, 2, "Empty copy", "red", None)
                .await
                .unwrap();
            assert_eq!(
                sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM tasks WHERE project_id = ?")
                    .bind(empty)
                    .fetch_one(&pool)
                    .await
                    .unwrap(),
                0
            );

            sqlx::query(
                "CREATE TRIGGER fail BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT, 'fail'); END",
            )
            .execute(&pool)
            .await
            .unwrap();
            assert!(copy_project(&pool, 1, "Failed", "blue", None)
                .await
                .is_err());
            assert!(copy_project(&pool, 999, "Missing", "blue", None)
                .await
                .is_err());
            assert_eq!(
                sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM projects")
                    .fetch_one(&pool)
                    .await
                    .unwrap(),
                4
            );
        });
    }
}
