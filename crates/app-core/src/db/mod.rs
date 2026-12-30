use crate::error::{AppError, AppResult};
use crate::utils::default_clone_directory;
use directories::ProjectDirs;
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

/// Thread-safe handle to the local SQLite database.
#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
    path: Option<PathBuf>,
}

impl Database {
    /// Resolve the platform-appropriate application data directory and open the SQLite database.
    pub fn open_default() -> AppResult<Self> {
        let proj = ProjectDirs::from("com", "AFNAN", "GitBatchCloner").ok_or_else(|| {
            AppError::SafetyCheck("Could not determine platform application data directory".into())
        })?;
        let data_dir = proj.data_local_dir();
        std::fs::create_dir_all(data_dir)?;
        let db_path = data_dir.join("github-auto-cloner.db");
        Self::open_at(&db_path)
    }

    /// Open (or create) the SQLite database at a specific path and run migrations.
    pub fn open_at(path: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;
        run_migrations(&conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            path: Some(path.to_path_buf()),
        })
    }

    /// Open an in-memory SQLite database for testing.
    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        run_migrations(&conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            path: None,
        })
    }

    pub fn path(&self) -> Option<&Path> {
        self.path.as_deref()
    }

    pub fn lock(&self) -> AppResult<MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|_| AppError::SafetyCheck("Database mutex poisoned".into()))
    }
}

fn run_migrations(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS repositories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL,
            type TEXT NOT NULL,
            username TEXT NOT NULL,
            repository_name TEXT,
            enabled INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            last_checked_at TEXT,
            last_cloned_at TEXT,
            status TEXT NOT NULL DEFAULT 'pending',
            clone_path TEXT
        );

        CREATE TABLE IF NOT EXISTS clone_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            repository_id INTEGER,
            repository_name TEXT,
            repository_url TEXT,
            action TEXT NOT NULL,
            status TEXT NOT NULL,
            message TEXT,
            timestamp TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS scheduled_jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            label TEXT,
            scheduled_at TEXT NOT NULL,
            repository_id INTEGER,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            executed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS cloned_repos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            repository_id INTEGER NOT NULL,
            repo_full_name TEXT NOT NULL,
            cloned_at TEXT NOT NULL DEFAULT (datetime('now')),
            clone_path TEXT
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_cloned_repos_unique
            ON cloned_repos(repository_id, repo_full_name);
        ",
    )?;

    let default_dir = default_clone_directory();
    let one_hour_ms = (60 * 60 * 1000).to_string();
    let defaults: [(&str, &str); 11] = [
        ("theme", "system"),
        ("clone_method", "curl"),
        ("start_with_windows", "1"),
        ("minimize_to_tray", "1"),
        ("auto_checking", "1"),
        ("check_interval_ms", &one_hour_ms),
        ("clone_directory", &default_dir),
        ("overwrite_existing", "1"),
        ("github_token", ""),
        ("last_check_time", ""),
        ("next_check_time", ""),
    ];

    let tx = conn.unchecked_transaction()?;
    {
        let mut stmt = tx.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)")?;
        for (key, value) in defaults {
            stmt.execute(rusqlite::params![key, value])?;
        }
    }

    if !cfg!(target_os = "windows") {
        tx.execute(
            "UPDATE settings SET value = '$HOME/Downloads'
             WHERE key = 'clone_directory'
               AND (value = '%USERPROFILE%\\Downloads' OR value LIKE '%\\Downloads%' OR value LIKE '%USERPROFILE%')",
            [],
        )?;
        tx.execute(
            "UPDATE repositories SET clone_path = replace(clone_path, '\\', '/') WHERE clone_path LIKE '%\\%'",
            [],
        )?;
        tx.execute(
            "UPDATE cloned_repos SET clone_path = replace(clone_path, '\\', '/') WHERE clone_path LIKE '%\\%'",
            [],
        )?;
    }

    tx.commit()?;
    Ok(())
}
