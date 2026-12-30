use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use ts_rs::TS;

/// A configured GitHub user or repository target.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct Repository {
    #[ts(type = "number")]
    pub id: i64,
    pub source: String,
    #[serde(rename = "type")]
    pub repo_type: String,
    pub username: String,
    pub repository_name: Option<String>,
    #[ts(type = "number")]
    pub enabled: i64,
    pub created_at: String,
    pub updated_at: String,
    pub last_checked_at: Option<String>,
    pub last_cloned_at: Option<String>,
    pub status: String,
    pub clone_path: Option<String>,
}

/// Payload returned when adding a repository target.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct AddRepositoryResult {
    #[ts(type = "number")]
    pub id: i64,
    pub source: String,
    #[serde(rename = "type")]
    pub repo_type: String,
    pub username: String,
    pub repo_name: Option<String>,
}

/// Partial update fields for a repository target.
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct UpdateRepositoryFields {
    #[ts(type = "number | null")]
    pub enabled: Option<i64>,
    pub clone_path: Option<String>,
    pub source: Option<String>,
    pub status: Option<String>,
}

/// Record of an individual cloned repository.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct ClonedRepo {
    #[ts(type = "number")]
    pub id: i64,
    #[ts(type = "number")]
    pub repository_id: i64,
    pub repo_full_name: String,
    pub cloned_at: String,
    pub clone_path: Option<String>,
}

/// An activity/clone log entry.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct CloneLog {
    #[ts(type = "number")]
    pub id: i64,
    #[ts(type = "number | null")]
    pub repository_id: Option<i64>,
    pub repository_name: Option<String>,
    pub repository_url: Option<String>,
    pub action: String,
    pub status: String,
    pub message: Option<String>,
    pub timestamp: String,
}

/// Filter parameters for querying logs.
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct LogFilters {
    pub status: Option<String>,
    pub search: Option<String>,
    pub date_from: Option<String>,
    pub date_to: Option<String>,
}

/// Aggregated dashboard statistics.
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct Stats {
    #[ts(type = "number")]
    pub repos: i64,
    #[ts(type = "number")]
    pub cloned: i64,
    #[ts(type = "number")]
    pub skipped: i64,
    #[ts(type = "number")]
    pub failed: i64,
}

/// A one-time scheduled clone job.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct ScheduledJob {
    #[ts(type = "number")]
    pub id: i64,
    pub label: Option<String>,
    pub scheduled_at: String,
    #[ts(type = "number | null")]
    pub repository_id: Option<i64>,
    pub status: String,
    pub created_at: String,
    pub executed_at: Option<String>,
}

/// Request payload to create a scheduled clone job.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct CreateScheduledJob {
    pub label: Option<String>,
    #[serde(rename = "scheduledAt")]
    pub scheduled_at: String,
    #[serde(rename = "repositoryId")]
    #[ts(type = "number | null")]
    pub repository_id: Option<i64>,
}

/// Availability check result for an external CLI tool.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct ToolAvailability {
    pub available: bool,
    pub version: Option<String>,
    pub error: Option<String>,
}

/// Result of verifying a GitHub Personal Access Token.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct TokenVerification {
    pub valid: bool,
    pub login: Option<String>,
    pub error: Option<String>,
}

/// Summary of a completed clone batch run.
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct CloneSummary {
    #[ts(type = "number")]
    pub cloned: u64,
    #[ts(type = "number")]
    pub skipped: u64,
    #[ts(type = "number")]
    pub failed: u64,
    pub errors: Vec<CloneErrorItem>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct CloneErrorItem {
    pub source: String,
    pub error: String,
}

/// Real-time progress event emitted during cloning.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum CloneProgressEvent {
    Start {
        total: usize,
    },
    Fetching {
        source: String,
    },
    Cloning {
        repo: String,
    },
    Progress {
        repo: String,
        line: String,
    },
    Cloned {
        repo: String,
        #[serde(rename = "destPath")]
        dest_path: String,
    },
    Skip {
        repo: String,
    },
    Error {
        source: Option<String>,
        repo: Option<String>,
        error: String,
    },
    Done {
        summary: CloneSummary,
    },
}

/// Platform metadata exposed to the frontend.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../../ui-web/src/bindings/")]
pub struct SystemInfo {
    pub platform: String,
    #[serde(rename = "defaultCloneDir")]
    pub default_clone_dir: String,
}

/// Map of setting key -> value.
pub type SettingsMap = HashMap<String, String>;

/// GitHub repository metadata returned by API or scraper.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitHubRepo {
    pub name: String,
    pub full_name: String,
    pub clone_url: String,
}

/// Parsed GitHub input target.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedGitHubInput {
    pub target_type: String,
    pub username: String,
    pub repo_name: Option<String>,
}
