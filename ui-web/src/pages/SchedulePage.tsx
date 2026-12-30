import React, { useEffect, useState } from "react";
import { api } from "../api/tauri";
import type { ScheduledJob } from "../bindings/ScheduledJob";
import { M3DatePickerDialog, M3DialTimePickerDialog } from "../components/DateTimePickers";
import { Icon } from "../components/Icons";
import { M3Dialog, formatDate } from "../components/UI";

interface SchedulePageProps {
  onNotify: (msg: string) => void;
  openDialogSignal: number;
}

export const SchedulePage: React.FC<SchedulePageProps> = ({
  onNotify,
  openDialogSignal,
}) => {
  const [jobs, setJobs] = useState<ScheduledJob[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);

  const now = new Date();
  const [dateStr, setDateStr] = useState(now.toISOString().split("T")[0]);
  const [timeStr, setTimeStr] = useState(
    `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
  );
  const [label, setLabel] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ScheduledJob | null>(null);

  const loadJobs = async () => {
    try {
      setJobs(await api.schedule.getAll());
    } catch {
      onNotify("Failed to load scheduled jobs");
    }
  };

  useEffect(() => {
    loadJobs();
  }, []);

  useEffect(() => {
    if (openDialogSignal > 0) {
      setErrorMsg("");
      setDialogOpen(true);
    }
  }, [openDialogSignal]);

  const handleSchedule = async () => {
    setErrorMsg("");
    const scheduled = new Date(`${dateStr}T${timeStr}:00`);
    if (Number.isNaN(scheduled.getTime()) || scheduled <= new Date()) {
      setErrorMsg("Scheduled time must be in the future");
      return;
    }
    const utcSql = scheduled.toISOString().replace("T", " ").split(".")[0];
    try {
      await api.schedule.add({
        label: label.trim() || "Scheduled Clone",
        scheduledAt: utcSql,
        repositoryId: null,
      });
      setDialogOpen(false);
      setLabel("");
      onNotify("Clone scheduled");
      await loadJobs();
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.schedule.delete(deleteTarget.id);
      setDeleteTarget(null);
      onNotify("Schedule deleted");
      await loadJobs();
    } catch (e) {
      onNotify(`Failed to delete: ${String(e)}`);
    }
  };

  return (
    <section className="page active" aria-label="Schedule">
      <div className="page-header">
        <h1 className="page-title">Schedule</h1>
        <div className="page-actions">
          <button
            className="md-btn md-btn-filled md-btn-icon"
            onClick={() => {
              setErrorMsg("");
              setDialogOpen(true);
            }}
          >
            <Icon name="add" size={18} />
            <span>Schedule Clone</span>
          </button>
        </div>
      </div>

      <div className="page-body">
        {jobs.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <Icon name="schedule" size={64} />
            </div>
            <div className="empty-state-title">No scheduled clones</div>
            <div className="empty-state-body">
              Schedule a one-time clone operation to run at a specific date and time.
            </div>
            <button
              className="md-btn md-btn-filled md-btn-icon"
              onClick={() => setDialogOpen(true)}
            >
              <Icon name="add" size={18} />
              <span>Schedule Clone</span>
            </button>
          </div>
        ) : (
          <div className="schedule-list">
            {jobs.map((job) => (
              <div className="schedule-item" key={job.id}>
                <span style={{ color: "var(--md-sys-color-primary)" }}>
                  <Icon name="schedule" size={32} />
                </span>
                <div className="schedule-item-info">
                  <div className="schedule-item-time">{formatDate(job.scheduled_at)}</div>
                  <div className="schedule-item-label">{job.label || "Scheduled Clone"}</div>
                  <div style={{ marginTop: 4 }}>
                    <span
                      className={`status-badge ${
                        job.status === "done"
                          ? "status-badge-active"
                          : job.status === "pending"
                          ? "status-badge-pending"
                          : "status-badge-error"
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                </div>
                <button
                  className="md-icon-btn"
                  title="Delete Schedule"
                  style={{ color: "var(--md-sys-color-error)" }}
                  onClick={() => setDeleteTarget(job)}
                  aria-label="Delete schedule"
                >
                  <Icon name="delete" size={20} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <M3Dialog
        open={dialogOpen}
        icon="schedule"
        headline="Schedule Repository Clone"
        onClose={() => setDialogOpen(false)}
        actions={
          <>
            <button className="md-btn md-btn-text" onClick={() => setDialogOpen(false)}>
              Cancel
            </button>
            <button className="md-btn md-btn-filled" onClick={handleSchedule}>
              Schedule
            </button>
          </>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <button
            className="md-btn md-btn-outlined md-btn-icon"
            style={{ justifyContent: "space-between" }}
            onClick={() => setDatePickerOpen(true)}
          >
            <span>Date: {dateStr}</span>
            <Icon name="calendar" size={18} />
          </button>
          <button
            className="md-btn md-btn-outlined md-btn-icon"
            style={{ justifyContent: "space-between" }}
            onClick={() => setTimePickerOpen(true)}
          >
            <span>Time: {timeStr}</span>
            <Icon name="access_time" size={18} />
          </button>
          <input
            type="text"
            className="md-field-input"
            placeholder="Label (optional)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          {errorMsg && <div className="text-error md-body-small">{errorMsg}</div>}
        </div>
      </M3Dialog>

      <M3DatePickerDialog
        open={datePickerOpen}
        value={dateStr}
        onChange={setDateStr}
        onClose={() => setDatePickerOpen(false)}
      />

      <M3DialTimePickerDialog
        open={timePickerOpen}
        value={timeStr}
        onChange={setTimeStr}
        onClose={() => setTimePickerOpen(false)}
      />

      <M3Dialog
        open={Boolean(deleteTarget)}
        icon="delete"
        headline="Delete Schedule"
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
        <p>Delete the scheduled clone for {formatDate(deleteTarget?.scheduled_at)}?</p>
      </M3Dialog>
    </section>
  );
};
