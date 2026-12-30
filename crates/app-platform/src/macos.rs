use crate::traits::{PlatformError, PlatformIntegration, PlatformResult};
use directories::BaseDirs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub struct MacOsPlatform;

fn launch_agent_path() -> PlatformResult<PathBuf> {
    let base = BaseDirs::new()
        .ok_or_else(|| PlatformError::Operation("Could not resolve macOS home directory".into()))?;
    Ok(base
        .home_dir()
        .join("Library")
        .join("LaunchAgents")
        .join("com.gitbatchcloner.app.plist"))
}

impl PlatformIntegration for MacOsPlatform {
    fn platform_name(&self) -> &'static str {
        "darwin"
    }

    fn set_autostart(&self, enabled: bool) -> PlatformResult<()> {
        let plist_path = launch_agent_path()?;
        if enabled {
            if let Some(parent) = plist_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let exe = std::env::current_exe()?;
            let plist = format!(
                r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.gitbatchcloner.app</string>
    <key>ProgramArguments</key>
    <array>
        <string>{}</string>
        <string>--hidden</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
</dict>
</plist>
"#,
                exe.display()
            );
            std::fs::write(&plist_path, plist)?;
        } else if plist_path.exists() {
            std::fs::remove_file(&plist_path)?;
        }
        Ok(())
    }

    fn is_autostart_enabled(&self) -> PlatformResult<bool> {
        let plist_path = launch_agent_path()?;
        Ok(plist_path.exists())
    }

    fn open_folder(&self, path: &Path) -> PlatformResult<()> {
        Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| PlatformError::Operation(format!("Failed to launch open: {e}")))?;
        Ok(())
    }
}
