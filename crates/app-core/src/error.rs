use thiserror::Error;

/// Core application error type.
#[derive(Debug, Error)]
pub enum AppError {
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("Network error: {0}")]
    Network(#[from] reqwest::Error),

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Invalid input: {0}")]
    Validation(String),

    #[error("GitHub API error: {0}")]
    GitHub(String),

    #[error("Clone operation already running. Please wait until it finishes.")]
    CloneAlreadyRunning,

    #[error("GIT_NOT_FOUND")]
    GitNotFound,

    #[error("CURL_AND_GIT_NOT_FOUND")]
    CurlAndGitNotFound,

    #[error("Clone failed: {0}")]
    CloneFailed(String),

    #[error("Safety check failed: {0}")]
    SafetyCheck(String),

    #[error("Not found: {0}")]
    NotFound(String),
}

pub type AppResult<T> = Result<T, AppError>;
