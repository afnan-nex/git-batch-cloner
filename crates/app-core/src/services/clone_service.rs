use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::models::{
    CloneErrorItem, CloneProgressEvent, CloneSummary, Repository, UpdateRepositoryFields,
};
use crate::repositories::{
    add_log, get_enabled_repositories, get_setting, is_repo_cloned, mark_repo_cloned,
    set_repository_last_checked, set_setting, update_repository,
};
use crate::services::git_service::{
    check_git_available, clone_with_archive, clone_with_git, directory_exists_path,
    remove_directory,
};
use crate::services::github_service::fetch_user_repos;
use crate::utils::{default_clone_directory, expand_path, sanitize_fs_name};
use chrono::Utc;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

#[derive(Clone, Default)]
pub struct CloneManager {
    running: Arc<AtomicBool>,
}

struct RunningGuard(Arc<AtomicBool>);

impl Drop for RunningGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

impl CloneManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::SeqCst)
    }

    fn acquire_guard(&self) -> AppResult<RunningGuard> {
        if self
            .running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err(AppError::CloneAlreadyRunning);
        }
        Ok(RunningGuard(Arc::clone(&self.running)))
    }

    /// Run a batch clone job across all enabled repositories.
    pub async fn run_clone_job<F>(
        &self,
        db: &Database,
        mut on_progress: F,
    ) -> AppResult<CloneSummary>
    where
        F: FnMut(CloneProgressEvent) + Send,
    {
        let _guard = self.acquire_guard()?;
        let mut summary = CloneSummary::default();

        let clone_method = get_setting(db, "clone_method")?.unwrap_or_else(|| "curl".into());
        if clone_method == "git" {
            let git_check = check_git_available().await;
            if !git_check.available {
                return Err(AppError::GitNotFound);
            }
        }

        let token = get_setting(db, "github_token")?.unwrap_or_default();
        let token_opt = if token.trim().is_empty() {
            None
        } else {
            Some(token.as_str())
        };
        let clone_dir_raw =
            get_setting(db, "clone_directory")?.unwrap_or_else(default_clone_directory);
        let base_dir = expand_path(&clone_dir_raw);
        let entries = get_enabled_repositories(db)?;

        if entries.is_empty() {
            summary.message = Some("No enabled repositories configured.".into());
            return Ok(summary);
        }

        on_progress(CloneProgressEvent::Start {
            total: entries.len(),
        });

        let overwrite_existing = get_setting(db, "overwrite_existing")?.as_deref() != Some("0");

        for entry in entries {
            if let Err(err) = self
                .process_entry(
                    db,
                    &entry,
                    token_opt,
                    &base_dir,
                    &clone_method,
                    overwrite_existing,
                    &mut summary,
                    &mut on_progress,
                )
                .await
            {
                let msg = err.to_string();
                summary.failed += 1;
                summary.errors.push(CloneErrorItem {
                    source: entry.source.clone(),
                    error: msg.clone(),
                });
                let _ = add_log(
                    db,
                    Some(entry.id),
                    Some(&entry.source),
                    None,
                    "check",
                    "failed",
                    Some(&msg),
                );
                on_progress(CloneProgressEvent::Error {
                    source: Some(entry.source.clone()),
                    repo: None,
                    error: msg,
                });
            }

            let _ = set_repository_last_checked(db, entry.id);
            tokio::time::sleep(Duration::from_millis(50)).await;
        }

        let now = Utc::now();
        let interval_ms: i64 = get_setting(db, "check_interval_ms")?
            .and_then(|v| v.parse().ok())
            .unwrap_or(60 * 60 * 1000);
        let next = now + chrono::Duration::milliseconds(interval_ms);
        let _ = set_setting(db, "last_check_time", &now.to_rfc3339());
        let _ = set_setting(db, "next_check_time", &next.to_rfc3339());

        on_progress(CloneProgressEvent::Done {
            summary: summary.clone(),
        });

        Ok(summary)
    }

    #[allow(clippy::too_many_arguments)]
    async fn process_entry<F>(
        &self,
        db: &Database,
        entry: &Repository,
        token: Option<&str>,
        base_dir: &Path,
        clone_method: &str,
        overwrite_existing: bool,
        summary: &mut CloneSummary,
        on_progress: &mut F,
    ) -> AppResult<()>
    where
        F: FnMut(CloneProgressEvent) + Send,
    {
        if entry.repo_type == "repo" {
            let repo_name = entry
                .repository_name
                .as_deref()
                .ok_or_else(|| AppError::Validation("Missing repository_name".into()))?;
            let repo_full_name = format!("{}/{}", entry.username, repo_name);
            let repo_url = format!("https://github.com/{repo_full_name}.git");
            let dest_path = base_dir
                .join(sanitize_fs_name(&entry.username))
                .join(sanitize_fs_name(repo_name));

            let already_cloned = is_repo_cloned(db, entry.id, &repo_full_name)?;
            let fs_exists = directory_exists_path(&dest_path).await;

            if fs_exists {
                if !overwrite_existing {
                    summary.skipped += 1;
                    let _ = add_log(
                        db,
                        Some(entry.id),
                        Some(&repo_full_name),
                        Some(&repo_url),
                        "check",
                        "skipped",
                        Some("Target directory already exists (overwrite disabled)"),
                    );
                    on_progress(CloneProgressEvent::Skip {
                        repo: repo_full_name,
                    });
                    return Ok(());
                }
                remove_directory(&dest_path).await?;
            } else if already_cloned {
                let _ = add_log(
                    db,
                    Some(entry.id),
                    Some(&repo_full_name),
                    Some(&repo_url),
                    "clone",
                    "info",
                    Some("Previously cloned but directory missing — re-cloning"),
                );
            }

            perform_clone(
                db,
                entry.id,
                &repo_full_name,
                &repo_url,
                &dest_path,
                token,
                clone_method,
                summary,
                on_progress,
            )
            .await
        } else {
            on_progress(CloneProgressEvent::Fetching {
                source: entry.username.clone(),
            });

            let repos = fetch_user_repos(&entry.username, token).await?;
            let _ = update_repository(
                db,
                entry.id,
                &UpdateRepositoryFields {
                    status: Some("active".into()),
                    ..Default::default()
                },
            );

            for repo in repos {
                let dest_path = base_dir
                    .join(sanitize_fs_name(&entry.username))
                    .join(sanitize_fs_name(&repo.name));

                let fs_exists = directory_exists_path(&dest_path).await;
                if fs_exists {
                    if !overwrite_existing {
                        summary.skipped += 1;
                        on_progress(CloneProgressEvent::Skip {
                            repo: repo.full_name,
                        });
                        continue;
                    }
                    remove_directory(&dest_path).await?;
                }

                if let Err(err) = perform_clone(
                    db,
                    entry.id,
                    &repo.full_name,
                    &repo.clone_url,
                    &dest_path,
                    token,
                    clone_method,
                    summary,
                    on_progress,
                )
                .await
                {
                    let msg = err.to_string();
                    summary.failed += 1;
                    let _ = add_log(
                        db,
                        Some(entry.id),
                        Some(&repo.full_name),
                        Some(&repo.clone_url),
                        "clone",
                        "failed",
                        Some(&msg),
                    );
                    on_progress(CloneProgressEvent::Error {
                        source: None,
                        repo: Some(repo.full_name),
                        error: msg,
                    });
                }

                tokio::time::sleep(Duration::from_millis(30)).await;
            }
            Ok(())
        }
    }

    /// Delete an existing destination directory and re-clone it fresh.
    pub async fn overwrite_clone(
        &self,
        db: &Database,
        repository_id: i64,
        repo_full_name: &str,
        repo_url: &str,
        dest_path_raw: &str,
    ) -> AppResult<()> {
        let _guard = self.acquire_guard()?;
        let token = get_setting(db, "github_token")?.unwrap_or_default();
        let token_opt = if token.trim().is_empty() {
            None
        } else {
            Some(token.as_str())
        };
        let clone_method = get_setting(db, "clone_method")?.unwrap_or_else(|| "curl".into());
        let dest_path = expand_path(dest_path_raw);

        remove_directory(&dest_path).await?;
        clone_with_fallback(
            repo_full_name,
            repo_url,
            &dest_path,
            token_opt,
            &clone_method,
            |_| {},
        )
        .await?;

        let dest_str = dest_path.to_string_lossy().to_string();
        mark_repo_cloned(db, repository_id, repo_full_name, Some(&dest_str))?;
        add_log(
            db,
            Some(repository_id),
            Some(repo_full_name),
            Some(repo_url),
            "overwrite",
            "success",
            Some(&format!("Overwritten and re-cloned to {dest_str}")),
        )?;

        Ok(())
    }
}

#[allow(clippy::too_many_arguments)]
async fn perform_clone<F>(
    db: &Database,
    repo_id: i64,
    repo_full_name: &str,
    repo_url: &str,
    dest_path: &Path,
    token: Option<&str>,
    clone_method: &str,
    summary: &mut CloneSummary,
    on_progress: &mut F,
) -> AppResult<()>
where
    F: FnMut(CloneProgressEvent) + Send,
{
    on_progress(CloneProgressEvent::Cloning {
        repo: repo_full_name.to_string(),
    });

    clone_with_fallback(
        repo_full_name,
        repo_url,
        dest_path,
        token,
        clone_method,
        |line| {
            on_progress(CloneProgressEvent::Progress {
                repo: repo_full_name.to_string(),
                line,
            });
        },
    )
    .await?;

    let dest_str = dest_path.to_string_lossy().to_string();
    mark_repo_cloned(db, repo_id, repo_full_name, Some(&dest_str))?;
    summary.cloned += 1;

    add_log(
        db,
        Some(repo_id),
        Some(repo_full_name),
        Some(repo_url),
        "clone",
        "success",
        Some(&format!("Cloned to {dest_str}")),
    )?;

    on_progress(CloneProgressEvent::Cloned {
        repo: repo_full_name.to_string(),
        dest_path: dest_str,
    });

    Ok(())
}

async fn clone_with_fallback<F>(
    repo_full_name: &str,
    repo_url: &str,
    dest_path: &Path,
    token: Option<&str>,
    clone_method: &str,
    mut on_line: F,
) -> AppResult<()>
where
    F: FnMut(String) + Send,
{
    if clone_method == "curl" {
        match clone_with_archive(repo_full_name, dest_path, token, &mut on_line).await {
            Ok(()) => Ok(()),
            Err(archive_err) => {
                on_line(format!(
                    "[Notice] Archive snapshot failed ({archive_err}), falling back to Git clone..."
                ));
                clone_with_git(repo_url, dest_path, token, &mut on_line)
                    .await
                    .map_err(|git_err| {
                        AppError::CloneFailed(format!(
                            "Archive snapshot failed ({archive_err}) and Git clone failed: {git_err}"
                        ))
                    })
            }
        }
    } else {
        match clone_with_git(repo_url, dest_path, token, &mut on_line).await {
            Ok(()) => Ok(()),
            Err(git_err) => {
                on_line(format!(
                    "[Notice] Git clone failed ({git_err}), attempting Archive snapshot fallback..."
                ));
                clone_with_archive(repo_full_name, dest_path, token, &mut on_line)
                    .await
                    .map_err(|archive_err| {
                        AppError::CloneFailed(format!(
                            "Git clone failed ({git_err}) and Archive fallback failed: {archive_err}"
                        ))
                    })
            }
        }
    }
}
