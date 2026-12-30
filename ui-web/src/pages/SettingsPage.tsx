import React, { useEffect, useState } from "react";
import { api, SettingsMap } from "../api/tauri";
import { Icon } from "../components/Icons";
import { M3Switch } from "../components/UI";

interface SettingsPageProps {
  onNotify: (msg: string) => void;
  onThemeChange: (theme: string) => void;
}

const INTERVAL_OPTIONS = [
  { label: "15 minutes", value: String(15 * 60 * 1000) },
  { label: "30 minutes", value: String(30 * 60 * 1000) },
  { label: "1 hour", value: String(60 * 60 * 1000) },
  { label: "2 hours", value: String(2 * 60 * 60 * 1000) },
  { label: "6 hours", value: String(6 * 60 * 60 * 1000) },
  { label: "12 hours", value: String(12 * 60 * 60 * 1000) },
  { label: "24 hours", value: String(24 * 60 * 60 * 1000) },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({ onNotify, onThemeChange }) => {
  const [settings, setSettings] = useState<SettingsMap>({});
  const [tokenInput, setTokenInput] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [tokenStatus, setTokenStatus] = useState("");
  const [cloneDir, setCloneDir] = useState("");
  const [gitVersion, setGitVersion] = useState("Checking...");

  useEffect(() => {
    (async () => {
      try {
        const s = await api.settings.getAll();
        setSettings(s);
        setTokenInput(s.github_token || "");
        setCloneDir(s.clone_directory || "");
      } catch {
        // Ignore
      }
      try {
        const git = await api.clone.checkGit();
        setGitVersion(git.available ? git.version || "Available" : git.error || "Not found");
      } catch {
        setGitVersion("Unavailable");
      }
    })();
  }, []);

  const updateSetting = async (key: string, value: string, toast?: string) => {
    try {
      await api.settings.set(key, value);
      setSettings((prev) => ({ ...prev, [key]: value }));
      if (toast) onNotify(toast);
    } catch (e) {
      onNotify(`Failed to save setting: ${String(e)}`);
    }
  };

  const handleBrowse = async () => {
    const picked = await api.system.browsePath();
    if (picked) {
      setCloneDir(picked);
      await updateSetting("clone_directory", picked, "Clone directory updated");
    }
  };

  const handleVerifyToken = async () => {
    setTokenStatus("Verifying...");
    try {
      const res = await api.github.verifyToken(tokenInput);
      if (res.valid) {
        await updateSetting("github_token", tokenInput.trim());
        setTokenStatus(`Verified as ${res.login}`);
        onNotify("GitHub token verified and saved");
      } else {
        setTokenStatus(res.error || "Invalid token");
      }
    } catch (e) {
      setTokenStatus(String(e));
    }
  };

  return (
    <section className="page active" aria-label="Settings">
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
      </div>

      <div className="page-body">
        <div className="settings-section">
          <div className="settings-section-title">General</div>

          <div className="settings-item">
            <div className="settings-item-left">
              <div className="settings-item-title">Start with system</div>
              <div className="settings-item-subtitle">
                Launch the application minimized when the operating system starts
              </div>
            </div>
            <M3Switch
              checked={settings.start_with_windows !== "0"}
              onChange={(v) => updateSetting("start_with_windows", v ? "1" : "0")}
              ariaLabel="Start with system"
            />
          </div>

          <div className="settings-item">
            <div className="settings-item-left">
              <div className="settings-item-title">Minimize to tray</div>
              <div className="settings-item-subtitle">
                When the window is closed, keep running in the system tray
              </div>
            </div>
            <M3Switch
              checked={settings.minimize_to_tray !== "0"}
              onChange={(v) => updateSetting("minimize_to_tray", v ? "1" : "0")}
              ariaLabel="Minimize to tray"
            />
          </div>

          <div className="settings-item">
            <div className="settings-item-left">
              <div className="settings-item-title">Automatic checking</div>
              <div className="settings-item-subtitle">
                Periodically check for new repositories on the configured schedule
              </div>
            </div>
            <M3Switch
              checked={settings.auto_checking !== "0"}
              onChange={(v) =>
                updateSetting(
                  "auto_checking",
                  v ? "1" : "0",
                  v ? "Automatic checking enabled" : "Automatic checking disabled"
                )
              }
              ariaLabel="Automatic checking"
            />
          </div>

          <div className="settings-item">
            <div className="settings-item-left">
              <div className="settings-item-title">Overwrite existing repositories</div>
              <div className="settings-item-subtitle">
                Automatically re-clone and replace existing repository folders on disk
              </div>
            </div>
            <M3Switch
              checked={settings.overwrite_existing !== "0"}
              onChange={(v) =>
                updateSetting(
                  "overwrite_existing",
                  v ? "1" : "0",
                  v ? "Auto-overwrite enabled" : "Auto-overwrite disabled"
                )
              }
              ariaLabel="Overwrite existing repositories"
            />
          </div>

          <div className="settings-item">
            <div className="settings-item-left">
              <div className="settings-item-title">Cloning Engine</div>
              <div className="settings-item-subtitle">
                Archive Snapshot downloads tarballs directly without API limits. Git Clone preserves full commit history.
              </div>
            </div>
            <select
              className="md-select"
              style={{ width: 220 }}
              value={settings.clone_method || "curl"}
              onChange={(e) => updateSetting("clone_method", e.target.value, "Cloning engine updated")}
              aria-label="Cloning Engine"
            >
              <option value="curl">Archive Snapshot (Default)</option>
              <option value="git">Git Clone (Full History)</option>
            </select>
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-section-title">Schedule</div>
          <div className="settings-item">
            <div className="settings-item-left">
              <div className="settings-item-title">Check interval</div>
              <div className="settings-item-subtitle">
                How often to automatically check for new repositories
              </div>
            </div>
            <select
              className="md-select"
              style={{ width: 170 }}
              value={settings.check_interval_ms || String(3600000)}
              onChange={(e) => updateSetting("check_interval_ms", e.target.value, "Check interval updated")}
              aria-label="Check interval"
            >
              {INTERVAL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-section-title">Appearance</div>
          <div className="settings-item">
            <div className="settings-item-left">
              <div className="settings-item-title">Theme</div>
              <div className="settings-item-subtitle">Choose light, dark, or system theme</div>
            </div>
            <select
              className="md-select"
              style={{ width: 170 }}
              value={settings.theme || "system"}
              onChange={(e) => {
                const t = e.target.value;
                onThemeChange(t);
                updateSetting("theme", t, `Theme set to ${t}`);
              }}
              aria-label="Theme"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-section-title">GitHub Authentication</div>
          <div className="settings-item" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
            <div className="settings-item-title">Personal Access Token (Optional)</div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type={showToken ? "text" : "password"}
                className="md-field-input"
                placeholder="ghp_..."
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                aria-label="GitHub Personal Access Token"
              />
              <button
                className="md-icon-btn"
                onClick={() => setShowToken((s) => !s)}
                aria-label="Toggle token visibility"
              >
                <Icon name={showToken ? "visibility_off" : "visibility"} size={20} />
              </button>
              <button className="md-btn md-btn-tonal" onClick={handleVerifyToken}>
                Verify & Save
              </button>
            </div>
            {tokenStatus && <div className="md-body-small text-on-surface-variant">{tokenStatus}</div>}
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-section-title">Storage & Tools</div>
          <div className="settings-item" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
            <div className="settings-item-title">Clone Directory</div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                className="md-field-input"
                value={cloneDir}
                onChange={(e) => setCloneDir(e.target.value)}
                onBlur={() => updateSetting("clone_directory", cloneDir)}
                aria-label="Clone Directory"
              />
              <button className="md-btn md-btn-outlined" onClick={handleBrowse}>
                Browse
              </button>
            </div>
            <div className="md-body-small text-on-surface-variant">
              Git CLI: {gitVersion}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
