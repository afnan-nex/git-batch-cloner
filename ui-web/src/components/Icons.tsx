import React from "react";

export type IconName =
  | "dashboard"
  | "repos"
  | "logs"
  | "schedule"
  | "settings"
  | "sync"
  | "add"
  | "delete"
  | "folder"
  | "refresh"
  | "search"
  | "check"
  | "check_circle"
  | "error"
  | "warning"
  | "info"
  | "skip_next"
  | "person"
  | "source"
  | "github"
  | "star"
  | "dark_mode"
  | "key"
  | "storage"
  | "access_time"
  | "calendar"
  | "visibility"
  | "visibility_off"
  | "running"
  | "logo";

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export const Icon: React.FC<IconProps> = ({ name, size = 20, className = "" }) => {
  const style = { width: size, height: size, flexShrink: 0 };

  if (name === "logo") {
    return (
      <svg viewBox="0 0 36 36" fill="none" style={style} className={className}>
        <circle cx="18" cy="18" r="18" fill="#6750A4" />
        <path
          d="M12 13v10m0 0l-3-3m3 3l3-3M24 23V13m0 0l-3 3m3-3l3 3"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const paths: Record<Exclude<IconName, "logo">, React.ReactNode> = {
    dashboard: <path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z" />,
    repos: <path d="M4 6h16v2H4V6zm0 4h16v10H4V10zm6 2v2h4v-2h-4z" />,
    logs: <path d="M4 4h16v16H4V4zm3 4v2h10V8H7zm0 4v2h10v-2H7zm0 4v2h7v-2H7z" />,
    schedule: <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.2 3.1.8-1.2-4.5-2.7V7z" />,
    settings: <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.9 3l-1.9-.6a7.1 7.1 0 0 0-.7-1.6l.9-1.8-2-2-1.8.9c-.5-.3-1-.5-1.6-.7L13 3h-2l-.6 1.9c-.6.2-1.1.4-1.6.7L7 4.7l-2 2 .9 1.8c-.3.5-.5 1-.7 1.6L3 11v2l1.9.6c.2.6.4 1.1.7 1.6l-.9 1.8 2 2 1.8-.9c.5.3 1 .5 1.6.7L11 21h2l.6-1.9c.6-.2 1.1-.4 1.6-.7l1.8.9 2-2-.9-1.8c.3-.5.5-1 .7-1.6l1.9-.6v-2z" />,
    sync: <path d="M12 4V1L8 5l4 4V6a6 6 0 0 1 6 6c0 1-.2 2-.7 2.8l1.5 1.5A8 8 0 0 0 12 4zm0 14a6 6 0 0 1-6-6c0-1 .2-2 .7-2.8L5.2 7.7A8 8 0 0 0 12 20v3l4-4-4-4v3z" />,
    add: <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />,
    delete: <path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />,
    folder: <path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z" />,
    refresh: <path d="M17.6 6.4A8 8 0 1 0 19.7 14h-2.1a6 6 0 1 1-1.4-6.2L13 11h7V4l-2.4 2.4z" />,
    search: <path d="M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z" />,
    check: <path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z" />,
    check_circle: <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2 15l-5-5 1.4-1.4L10 14.2l7.6-7.6L19 8l-9 9z" />,
    error: <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />,
    warning: <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />,
    info: <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />,
    skip_next: <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />,
    person: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4z" />,
    source: <path d="M20 6h-8l-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z" />,
    github: <path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z" />,
    star: <path d="M12 17.3l6.2 3.7-1.6-7L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2l5.4 4.8L5.8 21z" />,
    dark_mode: <path d="M12 3a9 9 0 1 0 9 9c0-.5 0-.9-.1-1.4A7 7 0 0 1 12 3z" />,
    key: <path d="M12.6 10A6 6 0 1 0 7 18a6 6 0 0 0 5.6-4H17v4h4v-4h2v-4H12.6zM7 14a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" />,
    storage: <path d="M2 20h20v-4H2v4zm2-3h2v2H4v-2zM2 4v4h20V4H2zm4 3H4V5h2v2zm-4 7h20v-4H2v4zm2-3h2v2H4v-2z" />,
    access_time: <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm.5 5H11v6l5.2 3.1.8-1.2-4.5-2.7V7z" />,
    calendar: <path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V9h14v11z" />,
    visibility: <path d="M12 4.5A11.8 11.8 0 0 0 1 12a11.8 11.8 0 0 0 22 0A11.8 11.8 0 0 0 12 4.5zM12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />,
    visibility_off: <path d="M2 4.3L3.3 3 21 20.7 19.7 22l-3.2-3.2A11.4 11.4 0 0 1 12 19.5 11.8 11.8 0 0 1 1 12a12 12 0 0 1 4.1-5.5L2 4.3z" />,
    running: <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm-1 14l-4-4 1.4-1.4L11 13.2l5.6-5.6L18 9l-7 7z" />,
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      style={style}
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
};
