use crate::traits::{PlatformError, PlatformIntegration, PlatformResult};
use std::path::Path;
use std::process::Command;
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APP_KEY_NAME: &str = "Git Batch Cloner";

pub struct WindowsPlatform;

impl PlatformIntegration for WindowsPlatform {
    fn platform_name(&self) -> &'static str {
        "win32"
    }

    fn set_autostart(&self, enabled: bool) -> PlatformResult<()> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu.create_subkey(RUN_SUBKEY)?;
        if enabled {
            let exe = std::env::current_exe()?;
            let cmd = format!("\"{}\" --hidden", exe.display());
            key.set_value(APP_KEY_NAME, &cmd)?;
        } else {
            let _ = key.delete_value(APP_KEY_NAME);
        }
        Ok(())
    }

    fn is_autostart_enabled(&self) -> PlatformResult<bool> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let Ok(key) = hkcu.open_subkey(RUN_SUBKEY) else {
            return Ok(false);
        };
        let val: Result<String, _> = key.get_value(APP_KEY_NAME);
        Ok(val.is_ok())
    }

    fn open_folder(&self, path: &Path) -> PlatformResult<()> {
        Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| PlatformError::Operation(format!("Failed to open Explorer: {e}")))?;
        Ok(())
    }
}
