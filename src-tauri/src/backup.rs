use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, Manager};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const SQLITE_MAGIC: &[u8; 16] = b"SQLite format 3\0";

#[tauri::command]
pub fn prepare_backup_temp_path(app: AppHandle) -> Result<String, String> {
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&data_dir).map_err(|e| e.to_string())?;
    let temp_db = data_dir.join("taskflow-backup-tmp.db");
    if temp_db.exists() {
        fs::remove_file(&temp_db).map_err(|e| e.to_string())?;
    }
    Ok(temp_db.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn export_backup(app: AppHandle, zip_path: String, temp_db_path: String) -> Result<usize, String> {
    let temp_db = PathBuf::from(&temp_db_path);
    let result = (|| -> Result<usize, String> {
        if !temp_db.exists() {
            return Err("No se encontró la copia temporal de la base de datos.".into());
        }

        let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let files_dir = data_dir.join("files");

        let zip_file = File::create(&zip_path).map_err(|e| format!("No se pudo crear el ZIP: {e}"))?;
        let mut zip = ZipWriter::new(zip_file);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

        // 1. Base de datos consistente generada por VACUUM INTO
        zip.start_file("taskflow.db", options)
            .map_err(|e| e.to_string())?;
        let mut db_file = File::open(&temp_db).map_err(|e| e.to_string())?;
        io::copy(&mut db_file, &mut zip).map_err(|e| e.to_string())?;

        // 2. Carpeta files/ con archivos adjuntos
        let mut attached_count = 0usize;
        if files_dir.exists() {
            for entry in WalkDir::new(&files_dir).into_iter().filter_map(Result::ok) {
                let path = entry.path();
                if !path.is_file() {
                    continue;
                }
                let rel = path.strip_prefix(&data_dir).map_err(|e| e.to_string())?;
                let zip_entry_name = rel.to_string_lossy().replace('\\', "/");
                zip.start_file(zip_entry_name, options)
                    .map_err(|e| e.to_string())?;
                let mut f = File::open(path).map_err(|e| e.to_string())?;
                io::copy(&mut f, &mut zip).map_err(|e| e.to_string())?;
                attached_count += 1;
            }
        }

        zip.finish().map_err(|e| e.to_string())?;
        Ok(attached_count)
    })();

    let _ = fs::remove_file(&temp_db);
    result
}

fn is_safe_relative(path: &Path) -> bool {
    path.components()
        .all(|c| matches!(c, Component::Normal(_)))
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    for entry in WalkDir::new(src).into_iter().filter_map(Result::ok) {
        let p = entry.path();
        let rel = p.strip_prefix(src).map_err(|e| e.to_string())?;
        if rel.as_os_str().is_empty() {
            continue;
        }
        let target = dst.join(rel);
        if p.is_dir() {
            fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        } else if p.is_file() {
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::copy(p, &target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn import_backup(app: AppHandle, zip_path: String) -> Result<usize, String> {
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let config_dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&data_dir).map_err(|e| e.to_string())?;
    fs::create_dir_all(&config_dir).map_err(|e| e.to_string())?;

    let restore_tmp = data_dir.join(".restore_tmp");
    if restore_tmp.exists() {
        let _ = fs::remove_dir_all(&restore_tmp);
    }
    fs::create_dir_all(&restore_tmp).map_err(|e| e.to_string())?;

    let result = (|| -> Result<usize, String> {
        let file = File::open(&zip_path).map_err(|e| format!("No se pudo abrir el ZIP: {e}"))?;
        let mut archive = ZipArchive::new(file).map_err(|e| format!("Archivo ZIP inválido: {e}"))?;

        let mut has_db = false;
        let mut restored_files = 0usize;

        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            if entry.is_dir() {
                continue;
            }
            let Some(enclosed) = entry.enclosed_name().map(PathBuf::from) else {
                continue;
            };
            if !is_safe_relative(&enclosed) {
                continue;
            }

            let is_db = enclosed == Path::new("taskflow.db");
            let is_attachment = enclosed.starts_with("files");
            if !is_db && !is_attachment {
                continue;
            }

            let dest = restore_tmp.join(&enclosed);
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = File::create(&dest).map_err(|e| e.to_string())?;
            io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
            out.flush().map_err(|e| e.to_string())?;

            if is_db {
                has_db = true;
            } else if is_attachment {
                restored_files += 1;
            }
        }

        if !has_db {
            return Err("El archivo ZIP no contiene taskflow.db.".into());
        }

        // Validar cabecera SQLite antes de tocar la BD actual
        let staged_db = restore_tmp.join("taskflow.db");
        let mut header = [0u8; 16];
        File::open(&staged_db)
            .and_then(|mut f| f.read_exact(&mut header))
            .map_err(|_| "El archivo taskflow.db dentro del backup está dañado.".to_string())?;
        if &header != SQLITE_MAGIC {
            return Err("taskflow.db no es una base de datos SQLite válida.".into());
        }

        // Limpiar archivos WAL/SHM residuales y reemplazar taskflow.db
        let target_db = config_dir.join("taskflow.db");
        let _ = fs::remove_file(config_dir.join("taskflow.db-wal"));
        let _ = fs::remove_file(config_dir.join("taskflow.db-shm"));
        fs::copy(&staged_db, &target_db)
            .map_err(|e| format!("No se pudo restaurar la base de datos: {e}"))?;

        // Reemplazar carpeta files/
        let target_files = data_dir.join("files");
        if target_files.exists() {
            fs::remove_dir_all(&target_files).map_err(|e| e.to_string())?;
        }
        let staged_files = restore_tmp.join("files");
        if staged_files.exists() {
            copy_dir_recursive(&staged_files, &target_files)?;
        } else {
            fs::create_dir_all(&target_files).map_err(|e| e.to_string())?;
        }

        Ok(restored_files)
    })();

    let _ = fs::remove_dir_all(&restore_tmp);
    result
}
