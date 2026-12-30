pub mod traits;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

pub use traits::{PlatformError, PlatformIntegration, PlatformResult};

/// Returns the active operating system's platform integration implementation.
pub fn current_platform() -> &'static dyn PlatformIntegration {
    #[cfg(target_os = "windows")]
    {
        &windows::WindowsPlatform
    }
    #[cfg(target_os = "linux")]
    {
        &linux::LinuxPlatform
    }
    #[cfg(target_os = "macos")]
    {
        &macos::MacOsPlatform
    }
}
