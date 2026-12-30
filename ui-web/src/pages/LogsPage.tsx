import React, { useEffect, useState } from "react";
import { api } from "../api/tauri";
import type { CloneLog } from "../bindings/CloneLog";
import { Icon, IconName } from "../components/Icons";
import { M3Dialog, formatDate } from "../components/UI";

interface LogsPageProps {
  onNotify: (msg: string) => void;
}

function statusIcon(status: string): IconName {
  switch (status) {
    case "success":
      return "check_circle";
    case "skipped":
      return "skip_next";
    case "failed":
      return "error";
    default:
      return "info";
  }
}

export const LogsPage: React.FC<LogsPageProps> = ({ onNotify }) => {
  const [logs, setLogs] = useState<CloneLog[]>([]);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const loadLogs = async (statusFilter = status) => {
    try {
      const data = await api.logs.getAll({
        status: statusFilter || null,
        search: null,
        date_from: null,
        date_to: null,
      });
      setLogs(data);
    } catch (e) {
      onNotify(`Failed to load logs: ${String(e)}`);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filtered = logs.filter((l) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (l.repository_name || "").toLowerCase().includes(q) ||
      (l.message || "").toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q)
    );
  });

  const handleClear = async () => {
    try {
      await api.logs.clear();
      setConfirmClear(false);
      onNotify("Activity logs cleared");
      await loadLogs();
    } catch (e) {
      onNotify(`Failed to clear logs: ${String(e)}`);
    }
  };

  return (
    <section className="page active" aria-label="Activity Logs">
      <div className="page-header">
        <h1 className="page-title">Activity Logs</h1>
        <div className="page-actions">
          <button
            className="md-btn md-btn-outlined md-btn-icon"
            onClick={() => setConfirmClear(true)}
          >
            <Icon name="delete" size={18} />
            <span>Clear Logs</span>
          </button>
          <button
            className="md-icon-btn"
            title="Refresh"
            onClick={() => loadLogs()}
            aria-label="Refresh logs"
          >
            <Icon name="refresh" size={20} />
          </button>
        </div>
      </div>

      <div className="page-body">
        <div className="log-filters">
          <div className="log-search-wrap">
            <span className="log-search-icon">
              <Icon name="search" size={20} />
            </span>
            <input
              type="search"
              className="log-search"
              placeholder="Search logs..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search logs"
            />
          </div>
          <div className="md-field" style={{ width: 160 }}>
            <div className="md-field-input-wrap">
              <select
                className="md-select"
                value={status}
                onChange={(e) => {
                  const val = e.target.value;
                  setStatus(val);
                  loadLogs(val);
                }}
                aria-label="Filter by status"
              >
                <option value="">All statuses</option>
                <option value="success">Success</option>
                <option value="skipped">Skipped</option>
                <option value="failed">Failed</option>
                <option value="info">Info</option>
              </select>
            </div>
          </div>
        </div>

        <div className="repo-table-wrap">
          <table className="md-table" aria-label="Activity logs">
            <thead>
              <tr>
                <th style={{ width: 48 }}>Status</th>
                <th>Time</th>
                <th>Repository</th>
                <th>Action</th>
                <th>Message</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="empty-state" style={{ padding: 40 }}>
                      <div className="empty-state-icon">
                        <Icon name="logs" size={48} />
                      </div>
                      <div className="empty-state-title">No logs found</div>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.slice(0, 500).map((log) => (
                  <tr key={log.id}>
                    <td style={{ textAlign: "center" }}>
                      <span className={`log-status-${log.status}`}>
                        <Icon name={statusIcon(log.status)} size={18} />
                      </span>
                    </td>
                    <td className="md-body-small text-on-surface-variant" style={{ whiteSpace: "nowrap" }}>
                      {formatDate(log.timestamp)}
                    </td>
                    <td className="md-body-medium">{log.repository_name || "--"}</td>
                    <td style={{ textTransform: "capitalize", fontSize: 13 }}>{log.action}</td>
                    <td className="md-body-small text-on-surface-variant">
                      {(log.message || "").slice(0, 200)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <M3Dialog
        open={confirmClear}
        icon="delete"
        headline="Clear Activity Logs"
        onClose={() => setConfirmClear(false)}
        actions={
          <>
            <button className="md-btn md-btn-text" onClick={() => setConfirmClear(false)}>
              Cancel
            </button>
            <button className="md-btn md-btn-error" onClick={handleClear}>
              Clear All
            </button>
          </>
        }
      >
        <p>Delete all recorded activity logs? This cannot be undone.</p>
      </M3Dialog>
    </section>
  );
};
