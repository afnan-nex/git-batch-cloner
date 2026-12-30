import React, { useEffect, useState } from "react";
import { api, SettingsMap } from "../api/tauri";
import type { Stats } from "../bindings/Stats";
import { Icon } from "../components/Icons";
import { formatDate } from "../components/UI";

export type PageId = "dashboard" | "repositories" | "logs" | "schedule" | "settings";

interface DashboardPageProps {
  isCloning: boolean;
  progressLines: string[];
  progressStatus: string;
  onCloneNow: () => void;
  onNavigate: (page: PageId) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  isCloning,
  progressLines,
  progressStatus,
  onCloneNow,
  onNavigate,
}) => {
  const [settings, setSettings] = useState<SettingsMap>({});
  const [stats, setStats] = useState<Stats>({ repos: 0, cloned: 0, skipped: 0, failed: 0 });

  const loadData = async () => {
    try {
      const [s, st] = await Promise.all([api.settings.getAll(), api.logs.getStats()]);
      setSettings(s);
      setStats(st);
    } catch {
      // Ignore transient load error
    }
  };

  useEffect(() => {
    loadData();
  }, [isCloning]);

  return (
    <section className="page active" aria-label="Dashboard">
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
        <div className="page-actions">
          <button
            className="md-btn md-btn-filled md-btn-icon"
            onClick={onCloneNow}
            disabled={isCloning}
          >
            <Icon name="sync" size={18} />
            <span>{isCloning ? "Cloning..." : "Clone Now"}</span>
          </button>
        </div>
      </div>

      <div className="page-body">
        <div className="dashboard-grid">
          <div className="md-card md-card-outlined">
            <div className="card-header">
              <span className="card-title">
                <Icon name="running" size={20} /> <span>Status</span>
              </span>
            </div>
            <div className="status-row">
              <div className="status-item">
                <span className="status-label">Application</span>
                <span className="md-status md-status-running" style={{ fontSize: 14, fontWeight: 500 }}>
                  <span className="md-status-dot" />
                  {isCloning ? "Cloning" : "Running"}
                </span>
              </div>
              <div className="status-item">
                <span className="status-label">Last Check</span>
                <span className="status-value">{formatDate(settings.last_check_time)}</span>
              </div>
              <div className="status-item">
                <span className="status-label">Next Check</span>
                <span className="status-value">{formatDate(settings.next_check_time)}</span>
              </div>
              <div className="status-item">
                <span className="status-label">Auto-Check</span>
                <span className="status-value">
                  {settings.auto_checking !== "0" ? "Enabled" : "Disabled"}
                </span>
              </div>
            </div>
          </div>

          <div className="md-card md-card-outlined">
            <div className="card-header">
              <span className="card-title">
                <Icon name="repos" size={20} /> <span>Statistics</span>
              </span>
            </div>
            <div className="stat-grid">
              {[
                { label: "Repositories", value: stats.repos, icon: "repos" as const },
                { label: "Cloned", value: stats.cloned, icon: "check_circle" as const },
                { label: "Skipped", value: stats.skipped, icon: "skip_next" as const },
                { label: "Failed", value: stats.failed, icon: "error" as const },
              ].map((s) => (
                <div className="stat-card" key={s.label}>
                  <span className="stat-card-icon">
                    <Icon name={s.icon} size={28} />
                  </span>
                  <div className="stat-card-value">{s.value}</div>
                  <div className="stat-card-label">{s.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="md-card md-card-outlined dashboard-grid-full">
            <div className="card-header">
              <span className="card-title">
                <Icon name="star" size={20} /> <span>Quick Actions</span>
              </span>
            </div>
            <div className="quick-actions">
              <button
                className="md-btn md-btn-filled md-btn-icon"
                onClick={onCloneNow}
                disabled={isCloning}
              >
                <Icon name="sync" size={18} />
                <span>Clone Now</span>
              </button>
              <button
                className="md-btn md-btn-tonal md-btn-icon"
                onClick={() => onNavigate("repositories")}
              >
                <Icon name="repos" size={18} />
                <span>Manage Repositories</span>
              </button>
              <button
                className="md-btn md-btn-tonal md-btn-icon"
                onClick={() => onNavigate("schedule")}
              >
                <Icon name="schedule" size={18} />
                <span>Schedule</span>
              </button>
              <button
                className="md-btn md-btn-tonal md-btn-icon"
                onClick={() => onNavigate("logs")}
              >
                <Icon name="logs" size={18} />
                <span>View Logs</span>
              </button>
              <button
                className="md-btn md-btn-outlined md-btn-icon"
                onClick={() => onNavigate("settings")}
              >
                <Icon name="settings" size={18} />
                <span>Settings</span>
              </button>
            </div>
          </div>

          <div className="clone-progress-area dashboard-grid-full">
            <div className="card-header">
              <span className="card-title">
                <Icon name="sync" size={20} /> <span>Clone Progress</span>
              </span>
              <span className="md-label-large">{progressStatus}</span>
            </div>
            {isCloning && (
              <div className="md-progress-linear">
                <div className="md-progress-linear-bar" />
              </div>
            )}
            <div className="clone-progress-log" aria-live="polite">
              {progressLines.length === 0 ? (
                <span className="text-on-surface-variant">
                  Ready. Click "Clone Now" to start cloning enabled repositories.
                </span>
              ) : (
                progressLines.map((line, i) => <div key={i}>{line}</div>)
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
