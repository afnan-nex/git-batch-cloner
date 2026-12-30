import React, { useRef, useState } from "react";
import { M3Dialog } from "./UI";

interface DatePickerProps {
  open: boolean;
  value: string; // YYYY-MM-DD
  onChange: (dateStr: string) => void;
  onClose: () => void;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const M3DatePickerDialog: React.FC<DatePickerProps> = ({
  open,
  value,
  onChange,
  onClose,
}) => {
  const initial = value ? new Date(`${value}T00:00:00`) : new Date();
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());
  const [selected, setSelected] = useState(value);

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayStr = new Date().toISOString().split("T")[0];

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <M3Dialog
      open={open}
      icon="calendar"
      headline="Select Date"
      onClose={onClose}
      actions={
        <>
          <button className="md-btn md-btn-text" onClick={onClose}>
            Cancel
          </button>
          <button
            className="md-btn md-btn-filled"
            onClick={() => {
              onChange(selected);
              onClose();
            }}
          >
            OK
          </button>
        </>
      }
    >
      <div className="m3-cal-wrap">
        <div className="m3-cal-header">
          <button className="md-icon-btn" onClick={prevMonth} aria-label="Previous month">
            ‹
          </button>
          <span className="m3-cal-title">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </span>
          <button className="md-icon-btn" onClick={nextMonth} aria-label="Next month">
            ›
          </button>
        </div>
        <div className="m3-cal-weekdays">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="m3-cal-grid">
          {Array.from({ length: firstDay }).map((_, idx) => (
            <span key={`empty-${idx}`} />
          ))}
          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const day = idx + 1;
            const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const isPast = dateStr < todayStr;
            const isSelected = dateStr === selected;
            return (
              <button
                key={dateStr}
                disabled={isPast}
                className={`m3-cal-day ${isSelected ? "selected" : ""} ${dateStr === todayStr ? "today" : ""}`}
                onClick={() => setSelected(dateStr)}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>
    </M3Dialog>
  );
};

interface TimePickerProps {
  open: boolean;
  value: string; // HH:MM (24h)
  onChange: (timeStr: string) => void;
  onClose: () => void;
}

export const M3DialTimePickerDialog: React.FC<TimePickerProps> = ({
  open,
  value,
  onChange,
  onClose,
}) => {
  const [h24, mInit] = (value || "12:00").split(":").map((n) => parseInt(n, 10) || 0);
  const [isPm, setIsPm] = useState(h24 >= 12);
  const [hour12, setHour12] = useState(h24 % 12 === 0 ? 12 : h24 % 12);
  const [minute, setMinute] = useState(mInit);
  const [mode, setMode] = useState<"hour" | "minute">("hour");
  const [keyboardMode, setKeyboardMode] = useState(false);
  const dialRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const rect = dialRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let angle = Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI) + 90;
    if (angle < 0) angle += 360;

    if (mode === "hour") {
      const h = Math.round(angle / 30) % 12;
      setHour12(h === 0 ? 12 : h);
    } else {
      const m = Math.round(angle / 6) % 60;
      setMinute(m);
    }
  };

  const handAngle = mode === "hour" ? (hour12 % 12) * 30 : minute * 6;

  const commit = () => {
    let finalH = hour12 % 12;
    if (isPm) finalH += 12;
    const formatted = `${String(finalH).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    onChange(formatted);
    onClose();
  };

  const dialNumbers =
    mode === "hour"
      ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
      : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

  return (
    <M3Dialog
      open={open}
      icon="access_time"
      headline="Select Time"
      onClose={onClose}
      actions={
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
          <button
            className="md-btn md-btn-text"
            onClick={() => setKeyboardMode((k) => !k)}
            title="Toggle keyboard input"
          >
            {keyboardMode ? "Dial" : "Keyboard"}
          </button>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="md-btn md-btn-text" onClick={onClose}>
              Cancel
            </button>
            <button className="md-btn md-btn-filled" onClick={commit}>
              OK
            </button>
          </div>
        </div>
      }
    >
      <div className="m3-tp-container">
        <div className="m3-tp-display">
          <button
            className={`m3-tp-seg ${mode === "hour" ? "active" : ""}`}
            onClick={() => setMode("hour")}
          >
            {String(hour12).padStart(2, "0")}
          </button>
          <span className="m3-tp-colon">:</span>
          <button
            className={`m3-tp-seg ${mode === "minute" ? "active" : ""}`}
            onClick={() => setMode("minute")}
          >
            {String(minute).padStart(2, "0")}
          </button>
          <div className="m3-tp-ampm">
            <button
              className={!isPm ? "active" : ""}
              onClick={() => setIsPm(false)}
            >
              AM
            </button>
            <button
              className={isPm ? "active" : ""}
              onClick={() => setIsPm(true)}
            >
              PM
            </button>
          </div>
        </div>

        {keyboardMode ? (
          <div style={{ display: "flex", gap: 12, justifyContent: "center", padding: "12px 0" }}>
            <input
              type="number"
              min={1}
              max={12}
              value={hour12}
              onChange={(e) => {
                const v = Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 1));
                setHour12(v);
              }}
              className="md-field-input"
              style={{ width: 80, textAlign: "center" }}
              aria-label="Hour"
            />
            <input
              type="number"
              min={0}
              max={59}
              value={minute}
              onChange={(e) => {
                const v = Math.max(0, Math.min(59, parseInt(e.target.value, 10) || 0));
                setMinute(v);
              }}
              className="md-field-input"
              style={{ width: 80, textAlign: "center" }}
              aria-label="Minute"
            />
          </div>
        ) : (
          <div
            ref={dialRef}
            className="m3-tp-dial"
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (dragging.current) updateFromPointer(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              dragging.current = false;
              if (mode === "hour") setMode("minute");
            }}
          >
            <div className="m3-tp-center-dot" />
            <div
              className="m3-tp-hand"
              style={{ transform: `rotate(${handAngle}deg)` }}
            >
              <div className="m3-tp-hand-knob" />
            </div>
            {dialNumbers.map((num, idx) => {
              const deg = idx * 30;
              const rad = ((deg - 90) * Math.PI) / 180;
              const r = 92;
              const x = 112 + r * Math.cos(rad);
              const y = 112 + r * Math.sin(rad);
              const isSelected = mode === "hour" ? hour12 === num : minute === num;
              return (
                <span
                  key={num}
                  className={`m3-tp-num ${isSelected ? "selected" : ""}`}
                  style={{ left: x, top: y }}
                >
                  {mode === "minute" ? String(num).padStart(2, "0") : num}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </M3Dialog>
  );
};
