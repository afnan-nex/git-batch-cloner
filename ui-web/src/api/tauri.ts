import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import type { AddRepositoryResult } from "../bindings/AddRepositoryResult";
import type { CloneLog } from "../bindings/CloneLog";
import type { CloneProgressEvent } from "../bindings/CloneProgressEvent";
import type { CloneSummary } from "../bindings/CloneSummary";
import type { ClonedRepo } from "../bindings/ClonedRepo";
import type { CreateScheduledJob } from "../bindings/CreateScheduledJob";
import type { LogFilters } from "../bindings/LogFilters";
import type { Repository } from "../bindings/Repository";
import type { ScheduledJob } from "../bindings/ScheduledJob";
import type { Stats } from "../bindings/Stats";
import type { SystemInfo } from "../bindings/SystemInfo";
import type { TokenVerification } from "../bindings/TokenVerification";
import type { ToolAvailability } from "../bindings/ToolAvailability";
import type { UpdateRepositoryFields } from "../bindings/UpdateRepositoryFields";

export type SettingsMap = Record<string, string>;

export const api = {
  repos: {
    getAll: (): Promise<Repository[]> => invoke("repos_get_all"),
    add: (input: string): Promise<AddRepositoryResult> => invoke("repos_add", { input }),
    update: (id: number, fields: UpdateRepositoryFields): Promise<boolean> =>
      invoke("repos_update", { id, fields }),
    delete: (id: number): Promise<boolean> => invoke("repos_delete", { id }),
    getCloneHistory: (id: number): Promise<ClonedRepo[]> =>
      invoke("repos_get_clone_history", { id }),
  },
  clone: {
    isRunning: (): Promise<boolean> => invoke("clone_is_running"),
    runNow: (): Promise<boolean> => invoke("clone_run_now"),
    overwrite: (
      repoId: number,
      repoFullName: string,
      repoUrl: string,
      destPath: string
    ): Promise<boolean> =>
      invoke("clone_overwrite", { repoId, repoFullName, repoUrl, destPath }),
    checkGit: (): Promise<ToolAvailability> => invoke("clone_check_git"),
    checkCurl: (): Promise<ToolAvailability> => invoke("clone_check_curl"),
    checkDirExists: (dirPath: string): Promise<boolean> =>
      invoke("clone_check_dir_exists", { dirPath }),
  },
  settings: {
    getAll: (): Promise<SettingsMap> => invoke("settings_get_all"),
    set: (key: string, value: string): Promise<boolean> =>
      invoke("settings_set", { key, value }),
    getStartWithWindows: (): Promise<boolean> => invoke("settings_get_start_with_windows"),
  },
  github: {
    verifyToken: (token: string): Promise<TokenVerification> =>
      invoke("github_verify_token", { token }),
  },
  logs: {
    getAll: (filters?: LogFilters): Promise<CloneLog[]> => invoke("logs_get_all", { filters }),
    getStats: (): Promise<Stats> => invoke("logs_get_stats"),
    clear: (): Promise<boolean> => invoke("logs_clear"),
  },
  schedule: {
    add: (data: CreateScheduledJob): Promise<number> => invoke("schedule_add", { data }),
    getAll: (): Promise<ScheduledJob[]> => invoke("schedule_get_all"),
    delete: (id: number): Promise<boolean> => invoke("schedule_delete", { id }),
  },
  system: {
    openFolder: (folderPath: string): Promise<boolean> =>
      invoke("system_open_folder", { folderPath }),
    browsePath: (): Promise<string | null> => invoke("system_browse_path"),
    showWindow: (page?: string): Promise<boolean> => invoke("system_show_window", { page }),
    info: (): Promise<SystemInfo> => invoke("system_info"),
  },
  events: {
    onCloneProgress: (cb: (ev: CloneProgressEvent) => void): Promise<UnlistenFn> =>
      listen<CloneProgressEvent>("clone:progress", (e) => cb(e.payload)),
    onCloneDone: (cb: (summary: CloneSummary) => void): Promise<UnlistenFn> =>
      listen<CloneSummary>("clone:done", (e) => cb(e.payload)),
    onCloneError: (cb: (err: string) => void): Promise<UnlistenFn> =>
      listen<string>("clone:error", (e) => cb(e.payload)),
    onNavigate: (cb: (page: string) => void): Promise<UnlistenFn> =>
      listen<string>("navigate", (e) => cb(e.payload)),
    onOpenScheduleDialog: (cb: () => void): Promise<UnlistenFn> =>
      listen("openScheduleDialog", () => cb()),
    onMainEvent: (cb: (payload: Record<string, unknown>) => void): Promise<UnlistenFn> =>
      listen<Record<string, unknown>>("main:event", (e) => cb(e.payload)),
  },
};
