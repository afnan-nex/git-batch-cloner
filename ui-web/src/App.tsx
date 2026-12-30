import React, { useCallback, useEffect, useState } from "react";
import { api } from "./api/tauri";
import type { CloneProgressEvent } from "./bindings/CloneProgressEvent";
import { Icon, IconName } from "./components/Icons";
import { M3Snackbar } from "./components/UI";
import { DashboardPage, PageId } from "./pages/DashboardPage";
import { LogsPage } from "./pages/LogsPage";
import { RepositoriesPage } from "./pages/RepositoriesPage";
import { SchedulePage } from "./pages/SchedulePage";
import { SettingsPage } from "./pages/SettingsPage";

const NAV_ITEMS: { id: PageId; label: string; icon: IconName }[] = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "repositories", label: "Repos", icon: "repos" },
  { id: "logs", label: "Logs", icon: "logs" },
  { id: "schedule", label: "Schedule", icon: "schedule" },
  { id: "settings", label: "Settings", icon: "settings" },
];

export const App: React.FC = () => {
  const [page, setPage] = useState<PageId>("dashboard");
  const [theme, setTheme] = useState("system");
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const [isCloning, setIsCloning] = useState(false);
  const [progressLines, setProgressLines] = useState<string[]>([]);
  const [progressStatus, setProgressStatus] = useState("");
  const [scheduleDialogSignal, setScheduleDialogSignal] = useState(0);

  const showSnackbar = useCallback((msg: string) => {
    setSnackbar(msg);
    window.setTimeout(() => {
      setSnackbar((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const appendProgress = useCallback((ev: CloneProgressEvent) => {
    switch (ev.type) {
      case "start":
        setIsCloning(true);
        setProgressLines([`Starting batch clone (${ev.total} target(s))...`]);
        setProgressStatus(`0 / ${ev.total}`);
        break;
      case "fetching":
        setProgressLines((prev) => [...prev.slice(-200), `Fetching repositories for ${ev.source}...`]);
        break;
      case "cloning":
        setProgressLines((prev) => [...prev.slice(-200), `Cloning ${ev.repo}...`]);
        setProgressStatus(`Cloning ${ev.repo}`);
        break;
      case "progress":
        setProgressLines((prev) => [...prev.slice(-200), `  ${ev.line}`]);
        break;
      case "cloned":
        setProgressLines((prev) => [...prev.slice(-200), `[OK] ${ev.repo} -> ${ev.destPath}`]);
        break;
      case "skip":
        setProgressLines((prev) => [...prev.slice(-200), `[SKIP] ${ev.repo}`]);
        break;
      case "error":
        setProgressLines((prev) => [
          ...prev.slice(-200),
          `[ERR] ${ev.repo || ev.source || "Unknown"}: ${ev.error}`,
        ]);
        break;
      case "done":
        setIsCloning(false);
        setProgressStatus(
          `Done: ${ev.summary.cloned} cloned, ${ev.summary.skipped} skipped, ${ev.summary.failed} failed`
        );
        break;
    }
  }, []);

  useEffect(() => {
    api.settings
      .getAll()
      .then((s) => setTheme(s.theme || "system"))
      .catch(() => setTheme("system"));

    const unlisteners: Array<() => void> = [];
    api.events.onCloneProgress(appendProgress).then((u) => unlisteners.push(u));
    api.events
      .onCloneDone((summary) => {
        setIsCloning(false);
        showSnackbar(`Clone complete: ${summary.cloned} cloned, ${summary.skipped} skipped`);
      })
      .then((u) => unlisteners.push(u));
    api.events
      .onCloneError((err) => {
        setIsCloning(false);
        showSnackbar(`Clone error: ${err}`);
      })
      .then((u) => unlisteners.push(u));
    api.events
      .onNavigate((p) => {
        if (NAV_ITEMS.some((item) => item.id === p)) {
          setPage(p as PageId);
        }
      })
      .then((u) => unlisteners.push(u));
    api.events
      .onOpenScheduleDialog(() => {
        setPage("schedule");
        setScheduleDialogSignal((n) => n + 1);
      })
      .then((u) => unlisteners.push(u));
    api.events
      .onMainEvent((payload) => {
        if (payload.type === "snackbar" && typeof payload.message === "string") {
          showSnackbar(payload.message);
        } else if (payload.type === "clone:start") {
          setIsCloning(true);
        } else if (payload.type === "clone:done") {
          setIsCloning(false);
        } else if (payload.type === "cloneProgress" && payload.data) {
          appendProgress(payload.data as CloneProgressEvent);
        }
      })
      .then((u) => unlisteners.push(u));

    return () => {
      unlisteners.forEach((u) => u());
    };
  }, [appendProgress, showSnackbar]);

  const handleCloneNow = async () => {
    try {
      setPage("dashboard");
      setIsCloning(true);
      await api.clone.runNow();
    } catch (e) {
      setIsCloning(false);
      showSnackbar(String(e));
    }
  };

  const themeClass =
    theme === "light" ? "theme-light" : theme === "dark" ? "theme-dark" : "theme-system";

  return (
    <div id="app" className={themeClass}>
      <nav className="nav-rail" role="navigation" aria-label="Main navigation">
        <div className="nav-rail-header">
          <span className="nav-rail-logo" title="Git Batch Cloner">
            <Icon name="logo" size={36} />
          </span>
        </div>
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            className={`nav-item ${page === item.id ? "active" : ""}`}
            onClick={() => setPage(item.id)}
            aria-label={item.label}
            title={item.label}
          >
            <span className="nav-indicator">
              <Icon name={item.icon} size={22} className="nav-icon" />
            </span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <main className="content-area">
        {page === "dashboard" && (
          <DashboardPage
            isCloning={isCloning}
            progressLines={progressLines}
            progressStatus={progressStatus}
            onCloneNow={handleCloneNow}
            onNavigate={setPage}
          />
        )}
        {page === "repositories" && (
          <RepositoriesPage onNotify={showSnackbar} onCloneNow={handleCloneNow} />
        )}
        {page === "logs" && <LogsPage onNotify={showSnackbar} />}
        {page === "schedule" && (
          <SchedulePage onNotify={showSnackbar} openDialogSignal={scheduleDialogSignal} />
        )}
        {page === "settings" && (
          <SettingsPage onNotify={showSnackbar} onThemeChange={setTheme} />
        )}
      </main>

      <M3Snackbar message={snackbar} />
    </div>
  );
};
