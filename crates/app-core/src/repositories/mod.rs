use crate::db::Database;
use crate::error::AppResult;
use crate::models::{
    CloneLog, ClonedRepo, CreateScheduledJob, LogFilters, Repository, ScheduledJob, SettingsMap,
    Stats, UpdateRepositoryFields,
};
use chrono::Utc;
use rusqlite::{params, OptionalExtension, Row};
use std::collections::HashMap;

fn now_sql() -> String {
    Utc::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

fn map_repository(row: &Row<'_>) -> rusqlite::Result<Repository> {
    Ok(Repository {
        id: row.get("id")?,
        source: row.get("source")?,
        repo_type: row.get("type")?,
        username: row.get("username")?,
        repository_name: row.get("repository_name")?,
        enabled: row.get("enabled")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        last_checked_at: row.get("last_checked_at")?,
        last_cloned_at: row.get("last_cloned_at")?,
        status: row.get("status")?,
        clone_path: row.get("clone_path")?,
    })
}

fn map_log(row: &Row<'_>) -> rusqlite::Result<CloneLog> {
    Ok(CloneLog {
        id: row.get("id")?,
        repository_id: row.get("repository_id")?,
        repository_name: row.get("repository_name")?,
        repository_url: row.get("repository_url")?,
        action: row.get("action")?,
        status: row.get("status")?,
        message: row.get("message")?,
        timestamp: row.get("timestamp")?,
    })
}

fn map_scheduled_job(row: &Row<'_>) -> rusqlite::Result<ScheduledJob> {
    Ok(ScheduledJob {
        id: row.get("id")?,
        label: row.get("label")?,
        scheduled_at: row.get("scheduled_at")?,
        repository_id: row.get("repository_id")?,
        status: row.get("status")?,
        created_at: row.get("created_at")?,
        executed_at: row.get("executed_at")?,
    })
}

// ─── Settings ────────────────────────────────────────────────────────────────

pub fn get_setting(db: &Database, key: &str) -> AppResult<Option<String>> {
    let conn = db.lock()?;
    let val = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![key],
            |row| row.get::<_, String>(0),
        )
        .optional()?;
    Ok(val)
}

pub fn set_setting(db: &Database, key: &str, value: &str) -> AppResult<()> {
    let conn = db.lock()?;
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
        params![key, value],
    )?;
    Ok(())
}

pub fn get_all_settings(db: &Database) -> AppResult<SettingsMap> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let mut map = HashMap::new();
    for row in rows {
        let (k, v) = row?;
        map.insert(k, v);
    }
    Ok(map)
}

// ─── Repositories ────────────────────────────────────────────────────────────

pub fn get_all_repositories(db: &Database) -> AppResult<Vec<Repository>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare("SELECT * FROM repositories ORDER BY created_at DESC")?;
    let rows = stmt.query_map([], map_repository)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn get_enabled_repositories(db: &Database) -> AppResult<Vec<Repository>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare("SELECT * FROM repositories WHERE enabled = 1")?;
    let rows = stmt.query_map([], map_repository)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn add_repository(
    db: &Database,
    source: &str,
    repo_type: &str,
    username: &str,
    repo_name: Option<&str>,
    clone_path: Option<&str>,
) -> AppResult<i64> {
    let conn = db.lock()?;
    let ts = now_sql();
    conn.execute(
        "INSERT INTO repositories (source, type, username, repository_name, enabled, clone_path, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7)",
        params![source, repo_type, username, repo_name, clone_path, ts, ts],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn update_repository(db: &Database, id: i64, fields: &UpdateRepositoryFields) -> AppResult<()> {
    let conn = db.lock()?;
    let ts = now_sql();
    let mut sets: Vec<&'static str> = Vec::new();
    let mut values: Vec<rusqlite::types::Value> = Vec::new();

    if let Some(enabled) = fields.enabled {
        sets.push("enabled = ?");
        values.push(enabled.into());
    }
    if let Some(ref clone_path) = fields.clone_path {
        sets.push("clone_path = ?");
        values.push(clone_path.clone().into());
    }
    if let Some(ref source) = fields.source {
        sets.push("source = ?");
        values.push(source.clone().into());
    }
    if let Some(ref status) = fields.status {
        sets.push("status = ?");
        values.push(status.clone().into());
    }

    sets.push("updated_at = ?");
    values.push(ts.into());
    values.push(id.into());

    let sql = format!("UPDATE repositories SET {} WHERE id = ?", sets.join(", "));
    conn.execute(&sql, rusqlite::params_from_iter(values))?;
    Ok(())
}

pub fn delete_repository(db: &Database, id: i64) -> AppResult<()> {
    let conn = db.lock()?;
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM repositories WHERE id = ?1", params![id])?;
    tx.execute(
        "DELETE FROM cloned_repos WHERE repository_id = ?1",
        params![id],
    )?;
    tx.commit()?;
    Ok(())
}

pub fn set_repository_last_checked(db: &Database, id: i64) -> AppResult<()> {
    let conn = db.lock()?;
    let ts = now_sql();
    conn.execute(
        "UPDATE repositories SET last_checked_at = ?1, updated_at = ?2 WHERE id = ?3",
        params![ts, ts, id],
    )?;
    Ok(())
}

// ─── Cloned Repos ────────────────────────────────────────────────────────────

pub fn is_repo_cloned(db: &Database, repository_id: i64, repo_full_name: &str) -> AppResult<bool> {
    let conn = db.lock()?;
    let found = conn
        .query_row(
            "SELECT id FROM cloned_repos WHERE repository_id = ?1 AND repo_full_name = ?2",
            params![repository_id, repo_full_name],
            |row| row.get::<_, i64>(0),
        )
        .optional()?;
    Ok(found.is_some())
}

pub fn mark_repo_cloned(
    db: &Database,
    repository_id: i64,
    repo_full_name: &str,
    clone_path: Option<&str>,
) -> AppResult<()> {
    let conn = db.lock()?;
    let ts = now_sql();
    let tx = conn.unchecked_transaction()?;

    let existing: Option<i64> = tx
        .query_row(
            "SELECT id FROM cloned_repos WHERE repository_id = ?1 AND repo_full_name = ?2",
            params![repository_id, repo_full_name],
            |row| row.get(0),
        )
        .optional()?;

    if existing.is_some() {
        tx.execute(
            "UPDATE cloned_repos SET cloned_at = ?1, clone_path = ?2 WHERE repository_id = ?3 AND repo_full_name = ?4",
            params![ts, clone_path, repository_id, repo_full_name],
        )?;
    } else {
        tx.execute(
            "INSERT INTO cloned_repos (repository_id, repo_full_name, cloned_at, clone_path) VALUES (?1, ?2, ?3, ?4)",
            params![repository_id, repo_full_name, ts, clone_path],
        )?;
    }

    tx.execute(
        "UPDATE repositories SET last_cloned_at = ?1 WHERE id = ?2",
        params![ts, repository_id],
    )?;

    tx.commit()?;
    Ok(())
}

pub fn get_cloned_repos_for_entry(db: &Database, repository_id: i64) -> AppResult<Vec<ClonedRepo>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare(
        "SELECT id, repository_id, repo_full_name, cloned_at, clone_path
         FROM cloned_repos WHERE repository_id = ?1 ORDER BY cloned_at DESC",
    )?;
    let rows = stmt.query_map(params![repository_id], |row| {
        Ok(ClonedRepo {
            id: row.get("id")?,
            repository_id: row.get("repository_id")?,
            repo_full_name: row.get("repo_full_name")?,
            cloned_at: row.get("cloned_at")?,
            clone_path: row.get("clone_path")?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

// ─── Logs ────────────────────────────────────────────────────────────────────

pub fn add_log(
    db: &Database,
    repository_id: Option<i64>,
    repository_name: Option<&str>,
    repository_url: Option<&str>,
    action: &str,
    status: &str,
    message: Option<&str>,
) -> AppResult<()> {
    let conn = db.lock()?;
    conn.execute(
        "INSERT INTO clone_logs (repository_id, repository_name, repository_url, action, status, message, timestamp)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            repository_id,
            repository_name,
            repository_url,
            action,
            status,
            message,
            now_sql()
        ],
    )?;
    Ok(())
}

pub fn get_logs(db: &Database, filters: &LogFilters) -> AppResult<Vec<CloneLog>> {
    let conn = db.lock()?;
    let mut conditions: Vec<&'static str> = Vec::new();
    let mut values: Vec<rusqlite::types::Value> = Vec::new();

    if let Some(ref status) = filters.status {
        if !status.is_empty() {
            conditions.push("status = ?");
            values.push(status.clone().into());
        }
    }
    if let Some(ref search) = filters.search {
        if !search.is_empty() {
            let pattern = format!("%{}%", search);
            conditions.push("(repository_name LIKE ? OR message LIKE ?)");
            values.push(pattern.clone().into());
            values.push(pattern.into());
        }
    }
    if let Some(ref from) = filters.date_from {
        if !from.is_empty() {
            conditions.push("timestamp >= ?");
            values.push(from.clone().into());
        }
    }
    if let Some(ref to) = filters.date_to {
        if !to.is_empty() {
            conditions.push("timestamp <= ?");
            values.push(to.clone().into());
        }
    }

    let mut sql = "SELECT * FROM clone_logs".to_string();
    if !conditions.is_empty() {
        sql.push_str(" WHERE ");
        sql.push_str(&conditions.join(" AND "));
    }
    sql.push_str(" ORDER BY timestamp DESC, id DESC LIMIT 500");

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(rusqlite::params_from_iter(values), map_log)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn clear_logs(db: &Database) -> AppResult<()> {
    let conn = db.lock()?;
    conn.execute("DELETE FROM clone_logs", [])?;
    Ok(())
}

pub fn get_stats(db: &Database) -> AppResult<Stats> {
    let conn = db.lock()?;
    let repos: i64 = conn.query_row("SELECT COUNT(*) FROM repositories", [], |row| row.get(0))?;
    let mut stats = Stats {
        repos,
        ..Default::default()
    };

    let mut stmt = conn.prepare("SELECT status, COUNT(*) FROM clone_logs GROUP BY status")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
    })?;
    for row in rows {
        let (status, count) = row?;
        match status.as_str() {
            "success" => stats.cloned = count,
            "skipped" => stats.skipped = count,
            "failed" => stats.failed = count,
            _ => {}
        }
    }
    Ok(stats)
}

// ─── Scheduled Jobs ──────────────────────────────────────────────────────────

pub fn add_scheduled_job(db: &Database, data: &CreateScheduledJob) -> AppResult<i64> {
    let conn = db.lock()?;
    let label = data
        .label
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("Scheduled Clone");
    conn.execute(
        "INSERT INTO scheduled_jobs (label, scheduled_at, repository_id, status, created_at)
         VALUES (?1, ?2, ?3, 'pending', ?4)",
        params![label, data.scheduled_at, data.repository_id, now_sql()],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn get_pending_scheduled_jobs(db: &Database) -> AppResult<Vec<ScheduledJob>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare(
        "SELECT * FROM scheduled_jobs WHERE status = 'pending' AND scheduled_at <= ?1 ORDER BY scheduled_at ASC",
    )?;
    let rows = stmt.query_map(params![now_sql()], map_scheduled_job)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn get_all_scheduled_jobs(db: &Database) -> AppResult<Vec<ScheduledJob>> {
    let conn = db.lock()?;
    let mut stmt = conn.prepare("SELECT * FROM scheduled_jobs ORDER BY scheduled_at DESC")?;
    let rows = stmt.query_map([], map_scheduled_job)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn mark_scheduled_job_done(db: &Database, id: i64) -> AppResult<()> {
    let conn = db.lock()?;
    conn.execute(
        "UPDATE scheduled_jobs SET status = 'done', executed_at = ?1 WHERE id = ?2",
        params![now_sql(), id],
    )?;
    Ok(())
}

pub fn delete_scheduled_job(db: &Database, id: i64) -> AppResult<()> {
    let conn = db.lock()?;
    conn.execute("DELETE FROM scheduled_jobs WHERE id = ?1", params![id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crud_repositories_and_logs() {
        let db = Database::open_in_memory().unwrap();
        let id = add_repository(
            &db,
            "afnan-nex",
            "user",
            "afnan-nex",
            None,
            Some("/tmp/afnan-nex"),
        )
        .unwrap();
        let all = get_all_repositories(&db).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].source, "afnan-nex");

        mark_repo_cloned(&db, id, "afnan-nex/demo", Some("/tmp/afnan-nex/demo")).unwrap();
        assert!(is_repo_cloned(&db, id, "afnan-nex/demo").unwrap());

        add_log(
            &db,
            Some(id),
            Some("afnan-nex/demo"),
            None,
            "clone",
            "success",
            Some("ok"),
        )
        .unwrap();
        let stats = get_stats(&db).unwrap();
        assert_eq!(stats.repos, 1);
        assert_eq!(stats.cloned, 1);

        delete_repository(&db, id).unwrap();
        assert!(get_all_repositories(&db).unwrap().is_empty());
    }
}
