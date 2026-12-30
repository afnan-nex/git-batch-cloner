use crate::db::Database;
use crate::models::{CloneProgressEvent, CloneSummary, ScheduledJob};
use crate::repositories::{get_pending_scheduled_jobs, get_setting, mark_scheduled_job_done};
use crate::services::clone_service::CloneManager;
use chrono::DateTime;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Mutex;
use tokio::task::JoinHandle;

/// Events emitted by the background scheduler to the presentation shell.
#[derive(Debug, Clone)]
pub enum SchedulerEvent {
    IntervalStarted,
    IntervalDone(CloneSummary),
    IntervalError(String),
    ScheduledJobStarted(ScheduledJob),
    ScheduledJobDone(ScheduledJob),
    ScheduledJobError(String),
    Progress(CloneProgressEvent),
}

/// Manages periodic background interval checks and one-time scheduled jobs.
#[derive(Clone, Default)]
pub struct SchedulerService {
    tasks: Arc<Mutex<Vec<JoinHandle<()>>>>,
}

impl SchedulerService {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn stop(&self) {
        let mut guard = self.tasks.lock().await;
        for handle in guard.drain(..) {
            handle.abort();
        }
    }

    pub async fn start<F>(&self, db: Database, clone_manager: CloneManager, emit: F)
    where
        F: Fn(SchedulerEvent) + Send + Sync + 'static,
    {
        self.stop().await;

        let auto_checking =
            get_setting(&db, "auto_checking").ok().flatten().as_deref() != Some("0");

        if !auto_checking {
            return;
        }

        let interval_ms: u64 = get_setting(&db, "check_interval_ms")
            .ok()
            .flatten()
            .and_then(|v| v.parse().ok())
            .unwrap_or(60 * 60 * 1000);

        let initial_delay_ms = compute_initial_delay_ms(&db, interval_ms);
        let emit = Arc::new(emit);

        // Periodic interval loop
        let db_int = db.clone();
        let cm_int = clone_manager.clone();
        let emit_int = Arc::clone(&emit);
        let interval_task = tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(initial_delay_ms)).await;
            loop {
                let enabled = get_setting(&db_int, "auto_checking")
                    .ok()
                    .flatten()
                    .as_deref()
                    != Some("0");
                if !enabled {
                    break;
                }

                if !cm_int.is_running() {
                    emit_int(SchedulerEvent::IntervalStarted);
                    let emit_prog = Arc::clone(&emit_int);
                    match cm_int
                        .run_clone_job(&db_int, move |ev| {
                            emit_prog(SchedulerEvent::Progress(ev));
                        })
                        .await
                    {
                        Ok(summary) => emit_int(SchedulerEvent::IntervalDone(summary)),
                        Err(e) => emit_int(SchedulerEvent::IntervalError(e.to_string())),
                    }
                }

                tokio::time::sleep(Duration::from_millis(interval_ms)).await;
            }
        });

        // One-time scheduled job poller (every 60s)
        let db_jobs = db;
        let cm_jobs = clone_manager;
        let emit_jobs = Arc::clone(&emit);
        let jobs_task = tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Duration::from_secs(60));
            loop {
                ticker.tick().await;
                let Ok(jobs) = get_pending_scheduled_jobs(&db_jobs) else {
                    continue;
                };
                for job in jobs {
                    let _ = mark_scheduled_job_done(&db_jobs, job.id);
                    if !cm_jobs.is_running() {
                        emit_jobs(SchedulerEvent::ScheduledJobStarted(job.clone()));
                        let emit_prog = Arc::clone(&emit_jobs);
                        match cm_jobs
                            .run_clone_job(&db_jobs, move |ev| {
                                emit_prog(SchedulerEvent::Progress(ev));
                            })
                            .await
                        {
                            Ok(_) => emit_jobs(SchedulerEvent::ScheduledJobDone(job)),
                            Err(e) => emit_jobs(SchedulerEvent::ScheduledJobError(e.to_string())),
                        }
                    }
                }
            }
        });

        let mut guard = self.tasks.lock().await;
        guard.push(interval_task);
        guard.push(jobs_task);
    }
}

fn compute_initial_delay_ms(db: &Database, interval_ms: u64) -> u64 {
    let last_raw = get_setting(db, "last_check_time")
        .ok()
        .flatten()
        .unwrap_or_default();
    if last_raw.trim().is_empty() {
        return 10_000;
    }

    let Ok(last_dt) = DateTime::parse_from_rfc3339(&last_raw) else {
        return 10_000;
    };

    let elapsed_ms = (chrono::Utc::now() - last_dt.with_timezone(&chrono::Utc))
        .num_milliseconds()
        .max(0) as u64;

    if elapsed_ms >= interval_ms {
        5_000
    } else {
        interval_ms - elapsed_ms
    }
}
