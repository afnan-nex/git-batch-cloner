import React from "react";
import { Icon, IconName } from "./Icons";

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "Never";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "Never";
  return d.toLocaleString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

interface SwitchProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}

export const M3Switch: React.FC<SwitchProps> = ({ id, checked, onChange, ariaLabel }) => (
  <label className="md-switch">
    <input
      id={id}
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={ariaLabel}
    />
    <span className="md-switch-track">
      <span className="md-switch-thumb" />
    </span>
  </label>
);

interface DialogProps {
  open: boolean;
  icon?: IconName;
  headline: string;
  onClose: () => void;
  children: React.ReactNode;
  actions?: React.ReactNode;
}

export const M3Dialog: React.FC<DialogProps> = ({
  open,
  icon,
  headline,
  onClose,
  children,
  actions,
}) => {
  if (!open) return null;
  return (
    <div
      className="md-dialog-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="md-dialog" role="dialog" aria-modal="true" aria-label={headline}>
        {icon && (
          <div className="md-dialog-icon">
            <Icon name={icon} size={24} />
          </div>
        )}
        <h2 className="md-dialog-headline">{headline}</h2>
        <div className="md-dialog-body">{children}</div>
        {actions && <div className="md-dialog-actions">{actions}</div>}
      </div>
    </div>
  );
};

interface SnackbarProps {
  message: string | null;
}

export const M3Snackbar: React.FC<SnackbarProps> = ({ message }) => {
  if (!message) return null;
  return (
    <div className="md-snackbar-container" aria-live="polite" aria-atomic="true">
      <div className="md-snackbar">{message}</div>
    </div>
  );
};
