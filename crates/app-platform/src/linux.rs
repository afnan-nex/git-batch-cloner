use crate::traits::{PlatformError, PlatformIntegration, PlatformResult};
use directories::BaseDirs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub struct LinuxPlatform;

fn autostart_desktop_path() -> PlatformResult<PathBuf> {
    let base = BaseDirs::new()
        .ok_or_else(|| PlatformError::Operation("Could not resolve XDG config directory".into()))?;
    Ok(base
        .config_dir()
        .join("autostart")
        .join("git-batch-cloner.desktop"))
}

impl PlatformIntegration for LinuxPlatform {
    fn platform_name(&self) -> &'static str {
        "linux"
    }

    fn set_autostart(&self, enabled: bool) -> PlatformResult<()> {
        let desktop_path = autostart_desktop_path()?;
        if enabled {
            if let Some(parent) = desktop_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let exe = std::env::current_exe()?;
            let content = format!(
                "[Desktop Entry]\nType=Application\nName=Git Batch Cloner\nExec=\"{}\" --hidden\nX-GNOME-Autostart-enabled=true\nTerminal=false\n",
                exe.display()
            );
            std::fs::write(&desktop_path, content)?;
        } else if desktop_path.exists() {
            std::fs::remove_file(&desktop_path)?;
        }
        Ok(())
    }

    fn is_autostart_enabled(&self) -> PlatformResult<bool> {
        let desktop_path = autostart_desktop_path()?;
        Ok(desktop_path.exists())
    }

    fn open_folder(&self, path: &Path) -> PlatformResult<()> {
        Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| PlatformError::Operation(format!("Failed to launch xdg-open: {e}")))?;
        Ok(())
    }
}
