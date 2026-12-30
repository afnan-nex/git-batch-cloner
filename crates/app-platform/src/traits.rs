use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum PlatformError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Platform operation failed: {0}")]
    Operation(String),
}

pub type PlatformResult<T> = Result<T, PlatformError>;

/// Cross-platform OS integration contract.
pub trait PlatformIntegration: Send + Sync {
    fn platform_name(&self) -> &'static str;
    fn set_autostart(&self, enabled: bool) -> PlatformResult<()>;
    fn is_autostart_enabled(&self) -> PlatformResult<bool>;
    fn open_folder(&self, path: &Path) -> PlatformResult<()>;
}
