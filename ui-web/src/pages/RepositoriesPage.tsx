import React, { useEffect, useState } from "react";
import { api } from "../api/tauri";
import type { Repository } from "../bindings/Repository";
import { Icon } from "../components/Icons";
import { M3Dialog, M3Switch, formatDate } from "../components/UI";

interface RepositoriesPageProps {
  onNotify: (msg: string) => void;
  onCloneNow: () => void;
}

export const RepositoriesPage: React.FC<RepositoriesPageProps> = ({
  onNotify,
  onCloneNow,
}) => {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [input, setInput] = useState("");
  const [addError, setAddError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Repository | null>(null);

  const loadRepos = async () => {
    setLoading(true);
    try {
      const list = await api.repos.getAll();
      setRepos(list);
    } catch (e) {
      onNotify(`Failed to load repositories: ${String(e)}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRepos();
  }, []);

  const handleAdd = async () => {
    setAddError("");
    try {
      await api.repos.add(input);
      setInput("");
      setAddOpen(false);
      onNotify("Repository target added");
      await loadRepos();
    } catch (e) {
      setAddError(String(e));
    }
  };

  const handleToggle = async (repo: Repository, checked: boolean) => {
    try {
      await api.repos.update(repo.id, {
        enabled: checked ? 1 : 0,
        clone_path: null,
        source: null,
        status: null,
      });
      setRepos((prev) =>
        prev.map((r) => (r.id === repo.id ? { ...r, enabled: checked ? 1 : 0 } : r))
      );
    } catch {
      onNotify("Failed to update repository");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.repos.delete(deleteTarget.id);
      onNotify(`Deleted ${deleteTarget.source}`);
      setDeleteTarget(null);
      await loadRepos();
    } catch (e) {
      onNotify(`Failed to delete: ${String(e)}`);
    }
  };

  const handleOpenFolder = async (repo: Repository) => {
    const target = repo.clone_path;
    if (!target) {
      onNotify("No clone path recorded yet");
      return;
    }
    const ok = await api.system.openFolder(target);
    if (!ok) onNotify("Could not open folder");
  };

  return (
    <section className="page active" aria-label="Repositories">
      <div className="page-header">
        <h1 className="page-title">Repositories</h1>
        <div className="page-actions">
          <button
            className="md-btn md-btn-filled md-btn-icon"
            onClick={() => {
              setAddError("");
              setAddOpen(true);
            }}
          >
            <Icon name="add" size={18} />
            <span>Add Repository</span>
          </button>
        </div>
      </div>

      <div className="page-body">
        {!loading && repos.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <Icon name="repos" size={64} />
            </div>
            <div className="empty-state-title">No repositories configured</div>
            <div className="empty-state-body">
              Add a GitHub username or repository URL to get started.
            </div>
            <button
              className="md-btn md-btn-filled md-btn-icon"
              onClick={() => setAddOpen(true)}
            >
              <Icon name="add" size={18} />
              <span>Add Repository</span>
            </button>
          </div>
        ) : (
          <div className="repo-table-wrap">
            <table className="md-table" aria-label="Repository list">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Last Check</th>
                  <th>Last Clone</th>
                  <th>Enabled</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {repos.map((repo) => (
                  <tr key={repo.id}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Icon name="github" size={20} />
                        <span style={{ fontWeight: 500 }}>{repo.source}</span>
                      </div>
                    </td>
                    <td>
                      <span
                        className={`repo-type-chip ${
                          repo.type === "user" ? "repo-type-user" : "repo-type-repo"
                        }`}
                      >
                        <Icon name={repo.type === "user" ? "person" : "source"} size={14} />
                        {repo.type === "user" ? "User" : "Repo"}
                      </span>
                    </td>
                    <td>
                      {repo.enabled === 0 ? (
                        <span className="status-badge status-badge-disabled">Disabled</span>
                      ) : repo.status === "active" ? (
                        <span className="status-badge status-badge-active">Active</span>
                      ) : repo.status === "error" ? (
                        <span className="status-badge status-badge-error">Error</span>
                      ) : (
                        <span className="status-badge status-badge-pending">Pending</span>
                      )}
                    </td>
                    <td className="md-body-small text-on-surface-variant">
                      {formatDate(repo.last_checked_at)}
                    </td>
                    <td className="md-body-small text-on-surface-variant">
                      {formatDate(repo.last_cloned_at)}
                    </td>
                    <td>
                      <M3Switch
                        checked={repo.enabled === 1}
                        onChange={(c) => handleToggle(repo, c)}
                        ariaLabel={`Toggle ${repo.source}`}
                      />
                    </td>
                    <td>
                      <div className="repo-actions" style={{ justifyContent: "flex-end" }}>
                        <button
                          className="md-icon-btn"
                          title="Clone Now"
                          onClick={onCloneNow}
                          aria-label={`Clone ${repo.source}`}
                        >
                          <Icon name="sync" size={20} />
                        </button>
                        <button
                          className="md-icon-btn"
                          title="Open Folder"
                          onClick={() => handleOpenFolder(repo)}
                          aria-label={`Open folder for ${repo.source}`}
                        >
                          <Icon name="folder" size={20} />
                        </button>
                        <button
                          className="md-icon-btn"
                          title="Delete"
                          style={{ color: "var(--md-sys-color-error)" }}
                          onClick={() => setDeleteTarget(repo)}
                          aria-label={`Delete ${repo.source}`}
                        >
                          <Icon name="delete" size={20} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <M3Dialog
        open={addOpen}
        icon="add"
        headline="Add GitHub Target"
        onClose={() => setAddOpen(false)}
        actions={
          <>
            <button className="md-btn md-btn-text" onClick={() => setAddOpen(false)}>
              Cancel
            </button>
            <button className="md-btn md-btn-filled" onClick={handleAdd}>
              Add
            </button>
          </>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <input
            type="text"
            className="md-field-input"
            placeholder="username, username/repo, or https://github.com/..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAdd();
            }}
            autoFocus
          />
          {addError && <div className="text-error md-body-small">{addError}</div>}
        </div>
      </M3Dialog>

      <M3Dialog
        open={Boolean(deleteTarget)}
        icon="delete"
        headline="Delete Repository"
        onClose={() => setDeleteTarget(null)}
        actions={
          <>
            <button className="md-btn md-btn-text" onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button className="md-btn md-btn-error" onClick={handleDelete}>
              Delete
            </button>
          </>
        }
      >
        <p>Remove <strong>{deleteTarget?.source}</strong> from tracked targets?</p>
      </M3Dialog>
    </section>
  );
};
