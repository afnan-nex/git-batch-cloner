use app_core::db::Database;
use app_core::error::AppError;
use app_core::models::{
    AddRepositoryResult, CloneLog, CloneProgressEvent, CloneSummary, ClonedRepo,
    CreateScheduledJob, LogFilters, Repository, ScheduledJob, SettingsMap, Stats, SystemInfo,
    TokenVerification, ToolAvailability, UpdateRepositoryFields,
};
use app_core::repositories;
use app_core::services::clone_service::CloneManager;
use app_core::services::git_service;
use app_core::services::github_service;
use app_core::services::scheduler_service::{SchedulerEvent, SchedulerService};
use app_core::utils::{default_clone_directory, expand_path, parse_github_input, sanitize_fs_name};
use app_platform::current_platform;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_notification::NotificationExt;

pub struct AppState {
    pub db: Database,
    pub clone_manager: CloneManager,
    pub scheduler: SchedulerService,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum MainEvent {
    Snackbar {
        message: String,
    },
    #[serde(rename = "clone:start")]
    CloneStart,
    #[serde(rename = "clone:done")]
    CloneDone,
    #[serde(rename = "clone:error")]
    CloneError {
        error: String,
    },
    CloneProgress {
        data: CloneProgressEvent,
    },
}

fn err_str(e: impl std::fmt::Display) -> String {
    e.to_string()
}

pub fn notify_summary(app: &AppHandle, summary: &CloneSummary) {
    let total = summary.cloned + summary.skipped + summary.failed;
    if total == 0 || (summary.cloned == 0 && summary.failed == 0) {
        return;
    }
    let mut parts = Vec::new();
    if summary.cloned > 0 {
        parts.push(format!("{} cloned", summary.cloned));
    }
    if summary.skipped > 0 {
        parts.push(format!("{} skipped", summary.skipped));
    }
    if summary.failed > 0 {
        parts.push(format!("{} failed", summary.failed));
    }
    let body = format!("Repository check completed.\n{}", parts.join(" · "));
    let _ = app
        .notification()
        .builder()
        .title("Git Batch Cloner")
        .body(body)
        .show();
}

pub fn start_scheduler_with_bridge(
    app: AppHandle,
    db: Database,
    clone_manager: CloneManager,
    scheduler: SchedulerService,
) {
    tauri::async_runtime::spawn(async move {
        let app_emit = app.clone();
        scheduler
            .start(db, clone_manager, move |ev| match ev {
                SchedulerEvent::Progress(p) => {
                    let _ = app_emit.emit("clone:progress", p);
                }
                SchedulerEvent::IntervalDone(summary) => {
                    notify_summary(&app_emit, &summary);
                    let _ = app_emit.emit("clone:done", summary);
                }
                SchedulerEvent::IntervalError(err) => {
                    let _ = app_emit
                        .notification()
                        .builder()
                        .title("Git Batch Cloner — Error")
                        .body(&err)
                        .show();
                    let _ = app_emit.emit("clone:error", err);
                }
                SchedulerEvent::ScheduledJobStarted(job) => {
                    let label = job.label.unwrap_or_else(|| "Scheduled Clone".into());
                    let _ = app_emit
                        .notification()
                        .builder()
                        .title("Git Batch Cloner")
                        .body(format!("Running scheduled clone: {label}"))
                        .show();
                }
                SchedulerEvent::ScheduledJobError(err) => {
                    let _ = app_emit
                        .notification()
                        .builder()
                        .title("Git Batch Cloner — Error")
                        .body(format!("Scheduled clone failed: {err}"))
                        .show();
                }
                SchedulerEvent::IntervalStarted | SchedulerEvent::ScheduledJobDone(_) => {}
            })
            .await;
    });
}

// ─── Repositories ────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn repos_get_all(state: State<'_, AppState>) -> Result<Vec<Repository>, String> {
    repositories::get_all_repositories(&state.db).map_err(err_str)
}

#[tauri::command]
pub async fn repos_add(
    state: State<'_, AppState>,
    input: String,
) -> Result<AddRepositoryResult, String> {
    let parsed = parse_github_input(&input).ok_or_else(|| {
        "Invalid GitHub URL or username. Enter a valid username, https://github.com/username, or https://github.com/username/repo".to_string()
    })?;

    let source = match &parsed.repo_name {
        Some(repo) => format!("{}/{}", parsed.username, repo),
        None => parsed.username.clone(),
    };

    let clone_dir_raw = repositories::get_setting(&state.db, "clone_directory")
        .map_err(err_str)?
        .unwrap_or_else(default_clone_directory);
    let base_dir = expand_path(&clone_dir_raw);

    let target_path = match &parsed.repo_name {
        Some(repo) => base_dir
            .join(sanitize_fs_name(&parsed.username))
            .join(sanitize_fs_name(repo)),
        None => base_dir.join(sanitize_fs_name(&parsed.username)),
    };

    let target_str = target_path.to_string_lossy().to_string();
    let id = repositories::add_repository(
        &state.db,
        &source,
        &parsed.target_type,
        &parsed.username,
        parsed.repo_name.as_deref(),
        Some(&target_str),
    )
    .map_err(err_str)?;

    let _ = repositories::add_log(
        &state.db,
        Some(id),
        Some(&source),
        None,
        "add",
        "success",
        Some(&format!("Added {}: {}", parsed.target_type, source)),
    );

    Ok(AddRepositoryResult {
        id,
        source,
        repo_type: parsed.target_type,
        username: parsed.username,
        repo_name: parsed.repo_name,
    })
}

#[tauri::command]
pub async fn repos_update(
    state: State<'_, AppState>,
    id: i64,
    fields: UpdateRepositoryFields,
) -> Result<bool, String> {
    repositories::update_repository(&state.db, id, &fields).map_err(err_str)?;
    Ok(true)
}

#[tauri::command]
pub async fn repos_delete(state: State<'_, AppState>, id: i64) -> Result<bool, String> {
    repositories::delete_repository(&state.db, id).map_err(err_str)?;
    Ok(true)
}

#[tauri::command]
pub async fn repos_get_clone_history(
    state: State<'_, AppState>,
    id: i64,
) -> Result<Vec<ClonedRepo>, String> {
    repositories::get_cloned_repos_for_entry(&state.db, id).map_err(err_str)
}

// ─── Clone ───────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn clone_is_running(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.clone_manager.is_running())
}

#[tauri::command]
pub async fn clone_run_now(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    if state.clone_manager.is_running() {
        return Err(AppError::CloneAlreadyRunning.to_string());
    }

    let clone_method = repositories::get_setting(&state.db, "clone_method")
        .map_err(err_str)?
        .unwrap_or_else(|| "curl".into());

    if clone_method == "git" {
        let git_check = git_service::check_git_available().await;
        if !git_check.available {
            return Err("GIT_NOT_FOUND".into());
        }
    }

    let db = state.db.clone();
    let cm = state.clone_manager.clone();
    tauri::async_runtime::spawn(async move {
        let app_prog = app.clone();
        match cm
            .run_clone_job(&db, move |ev| {
                let _ = app_prog.emit("clone:progress", ev);
            })
            .await
        {
            Ok(summary) => {
                notify_summary(&app, &summary);
                let _ = app.emit("clone:done", summary);
            }
            Err(e) => {
                let _ = app.emit("clone:error", e.to_string());
            }
        }
    });

    Ok(true)
}

#[tauri::command]
pub async fn clone_overwrite(
    state: State<'_, AppState>,
    repo_id: i64,
    repo_full_name: String,
    repo_url: String,
    dest_path: String,
) -> Result<bool, String> {
    state
        .clone_manager
        .overwrite_clone(&state.db, repo_id, &repo_full_name, &repo_url, &dest_path)
        .await
        .map_err(err_str)?;
    Ok(true)
}

#[tauri::command]
pub async fn clone_check_git() -> Result<ToolAvailability, String> {
    Ok(git_service::check_git_available().await)
}

#[tauri::command]
pub async fn clone_check_curl() -> Result<ToolAvailability, String> {
    Ok(git_service::check_curl_available().await)
}

#[tauri::command]
pub async fn clone_check_dir_exists(dir_path: String) -> Result<bool, String> {
    Ok(git_service::directory_exists(&dir_path).await)
}

// ─── Settings ────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn settings_get_all(state: State<'_, AppState>) -> Result<SettingsMap, String> {
    repositories::get_all_settings(&state.db).map_err(err_str)
}

#[tauri::command]
pub async fn settings_set(
    app: AppHandle,
    state: State<'_, AppState>,
    key: String,
    value: String,
) -> Result<bool, String> {
    const ALLOWED: &[&str] = &[
        "theme",
        "clone_method",
        "start_with_windows",
        "minimize_to_tray",
        "auto_checking",
        "overwrite_existing",
        "check_interval_ms",
        "clone_directory",
        "github_token",
        "last_check_time",
        "next_check_time",
    ];
    if !ALLOWED.contains(&key.as_str()) {
        return Err(format!("Setting \"{key}\" not allowed"));
    }

    repositories::set_setting(&state.db, &key, &value).map_err(err_str)?;

    if key == "start_with_windows" {
        let _ = current_platform().set_autostart(value == "1");
    }
    if key == "auto_checking" || key == "check_interval_ms" {
        start_scheduler_with_bridge(
            app,
            state.db.clone(),
            state.clone_manager.clone(),
            state.scheduler.clone(),
        );
    }

    Ok(true)
}

#[tauri::command]
pub async fn settings_get_start_with_windows() -> Result<bool, String> {
    current_platform().is_autostart_enabled().map_err(err_str)
}

// ─── GitHub ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn github_verify_token(token: String) -> Result<TokenVerification, String> {
    if token.trim().is_empty() {
        return Err("Token is required".into());
    }
    github_service::verify_token(token.trim())
        .await
        .map_err(err_str)
}

// ─── Logs ────────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn logs_get_all(
    state: State<'_, AppState>,
    filters: Option<LogFilters>,
) -> Result<Vec<CloneLog>, String> {
    repositories::get_logs(&state.db, &filters.unwrap_or_default()).map_err(err_str)
}

#[tauri::command]
pub async fn logs_get_stats(state: State<'_, AppState>) -> Result<Stats, String> {
    repositories::get_stats(&state.db).map_err(err_str)
}

#[tauri::command]
pub async fn logs_clear(state: State<'_, AppState>) -> Result<bool, String> {
    repositories::clear_logs(&state.db).map_err(err_str)?;
    Ok(true)
}

// ─── Schedule ────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn schedule_add(
    state: State<'_, AppState>,
    data: CreateScheduledJob,
) -> Result<i64, String> {
    if data.scheduled_at.trim().is_empty() {
        return Err("scheduledAt is required".into());
    }
    repositories::add_scheduled_job(&state.db, &data).map_err(err_str)
}

#[tauri::command]
pub async fn schedule_get_all(state: State<'_, AppState>) -> Result<Vec<ScheduledJob>, String> {
    repositories::get_all_scheduled_jobs(&state.db).map_err(err_str)
}

#[tauri::command]
pub async fn schedule_delete(state: State<'_, AppState>, id: i64) -> Result<bool, String> {
    repositories::delete_scheduled_job(&state.db, id).map_err(err_str)?;
    Ok(true)
}

// ─── System ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn system_open_folder(folder_path: String) -> Result<bool, String> {
    let resolved = expand_path(&folder_path);
    match current_platform().open_folder(&resolved) {
        Ok(()) => Ok(true),
        Err(_) => Ok(false),
    }
}

#[tauri::command]
pub async fn system_browse_path(app: AppHandle) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("Select Clone Directory")
        .pick_folder(move |folder| {
            let path = folder.map(|f| f.to_string());
            let _ = tx.send(path);
        });
    Ok(rx.await.ok().flatten())
}

#[tauri::command]
pub async fn system_show_window(app: AppHandle, page: Option<String>) -> Result<bool, String> {
    show_main_window(&app, page.as_deref());
    Ok(true)
}

#[tauri::command]
pub async fn system_info() -> Result<SystemInfo, String> {
    Ok(SystemInfo {
        platform: current_platform().platform_name().to_string(),
        default_clone_dir: default_clone_directory(),
    })
}

pub fn show_main_window(app: &AppHandle, page: Option<&str>) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        if let Some(p) = page {
            let _ = app.emit("navigate", p);
        }
    }
}
