/**
 * Data-access boundary between the UI and the ORBIT backend.
 *
 * Inside the desktop shell every call is a typed Tauri `invoke` to a
 * validated Rust command. In a plain browser tab (`npm run dev` only) there is
 * no backend, so read-only preview fixtures are served and every mutation
 * fails with an explicit message — nothing pretends to work.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  Agent,
  AgentConfiguration,
  AppInfo,
  ChangedFile,
  ActivityInterval,
  FileDiff,
  Group,
  Project,
  Session,
  SessionEvent,
  Settings,
  StartSessionInput,
  Worktree,
} from "@/types/domain";

export type DataSource = "preview" | "native";

export const runtime = {
  /** True when running inside the Tauri desktop shell (vs. a plain browser tab). */
  isDesktop: isTauri(),
};

const NEEDS_DESKTOP = "This action needs the ORBIT desktop app (the browser preview has no backend).";

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!runtime.isDesktop) throw new Error(NEEDS_DESKTOP);
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw new Error(typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e));
  }
}

async function preview() {
  return import("@/mocks/fixtures");
}

export const api = {
  appInfo: () => call<AppInfo>("app_info"),

  async projects(): Promise<Project[]> {
    if (!runtime.isDesktop) return (await preview()).mockProjects;
    return call("projects_list");
  },
  addProject: (path: string) => call<Project>("project_add", { path }),
  updateProject: (id: string, patch: { name?: string; pinned?: boolean }) => call<Project>("project_update", { id, ...patch }),
  removeProject: (id: string) => call<void>("project_remove", { id }),
  async activity(): Promise<ActivityInterval[]> {
    if (!runtime.isDesktop) return (await preview()).mockActivity();
    return call("activity_intervals");
  },
  async groups(): Promise<Group[]> {
    if (!runtime.isDesktop) return (await preview()).mockGroups;
    return call("groups_list");
  },
  createGroup: (name: string, projectIds: string[], childGroupIds: string[] = [], parentId: string | null = null) =>
    call<Group>("group_create", { name, projectIds, childGroupIds, parentId }),
  setGroupParent: (id: string, parentId: string | null) => call<Group>("group_set_parent", { id, parentId }),
  reorder: (kind: "project" | "group", ids: string[]) => call<void>("sidebar_reorder", { kind, ids }),
  renameGroup: (id: string, name: string) => call<Group>("group_rename", { id, name }),
  deleteGroup: (id: string) => call<void>("group_delete", { id }),
  setProjectGroup: (id: string, groupId: string | null) => call<Project>("project_set_group", { id, groupId }),
  async projectIcon(id: string): Promise<string | null> {
    if (!runtime.isDesktop) return null;
    return call("project_icon", { id });
  },
  projectBranches: (id: string) => call<string[]>("project_branches", { id }),
  openFolder: (target: { projectId?: string; sessionId?: string }) => call<void>("open_folder", target),

  async agents(refresh = false): Promise<Agent[]> {
    if (!runtime.isDesktop) return (await preview()).mockAgents;
    return call("agents_list", { refresh });
  },
  configureAgent: (id: string, configuration: AgentConfiguration) => call<Agent[]>("agent_configure", { id, configuration }),
  addCustomAgent: (name: string, path: string, extraArgs: string[]) => call<Agent[]>("agent_add_custom", { name, path, extraArgs }),
  removeCustomAgent: (id: string) => call<Agent[]>("agent_remove_custom", { id }),

  async sessions(): Promise<Session[]> {
    if (!runtime.isDesktop) return (await preview()).mockSessions;
    return call("sessions_list");
  },
  async events(limit = 500): Promise<SessionEvent[]> {
    if (!runtime.isDesktop) return (await preview()).mockEvents;
    return call("events_list", { limit });
  },
  startSession: (input: StartSessionInput) => call<Session>("session_start", { input }),
  resumeSession: (id: string, mode: "resume" | "continue" | "new", cols: number, rows: number) =>
    call<Session>("session_resume", { id, mode, cols, rows }),
  write: (id: string, data: string) => call<void>("session_write", { id, data }),
  sendMessage: (id: string, text: string) => call<void>("session_send_message", { id, text }),
  resize: (id: string, cols: number, rows: number) => call<void>("session_resize", { id, cols, rows }),
  stop: (id: string) => call<void>("session_stop", { id }),
  async output(id: string): Promise<{ data: string; seq: number; live: boolean }> {
    if (!runtime.isDesktop) {
      const lines = (await preview()).mockTerminalTranscript[id] ?? [];
      return { data: lines.join("\r\n"), seq: 0, live: false };
    }
    return call("session_output", { id });
  },
  renameSession: (id: string, title: string) => call<void>("session_rename", { id, title }),
  deleteSession: (id: string) => call<void>("session_delete", { id }),
  async changes(id: string): Promise<ChangedFile[]> {
    if (!runtime.isDesktop) return [];
    return call("session_changes", { id });
  },
  fileDiff: (id: string, path: string) => call<FileDiff>("session_file_diff", { id, path }),

  async worktrees(): Promise<Worktree[]> {
    if (!runtime.isDesktop) return [];
    return call("worktrees_list");
  },
  removeWorktree: (path: string, force: boolean) => call<void>("worktree_remove", { path, force }),

  async settings(): Promise<Settings> {
    if (!runtime.isDesktop) return {};
    return call("settings_get");
  },
  setSetting: (key: string, value: unknown) => call<void>("settings_set", { key, value }),

  /** Folder ORBIT was launched with from Explorer, if the UI hasn't shown it yet. */
  async takePendingOpen(): Promise<OpenRequest | null> {
    if (!runtime.isDesktop) return null;
    return call("take_pending_open");
  },
  async shellIntegration(): Promise<ShellIntegration> {
    if (!runtime.isDesktop) return { supported: false, enabled: false, stale: false, executable: "" };
    return call("shell_integration_get");
  },
  setShellIntegration: (enabled: boolean) => call<ShellIntegration>("shell_integration_set", { enabled }),

  /** Stage everything in the project and commit it (never pushes). Returns the short hash. */
  gitCommit: (sessionId: string, message: string) => call<string>("git_commit", { sessionId, message }),
  openInEditor: (projectId: string) => call<void>("open_in_editor", { projectId }),
  openUrl: (url: string) => call<void>("open_url", { url }),
  async projectLinks(projectId: string): Promise<{ label: string; url: string }[]> {
    if (!runtime.isDesktop) return [{ label: "localhost:3000", url: "http://localhost:3000" }];
    return call("project_links", { projectId });
  },

  /** Images the agent mentioned or created since it started, newest first. */
  async sessionImages(sessionId: string): Promise<ImageRef[]> {
    if (!runtime.isDesktop) return [];
    return call("session_images", { sessionId });
  },
  imageData: (sessionId: string, path: string) => call<string>("image_data", { sessionId, path }),
  imageOpen: (sessionId: string, path: string) => call<void>("image_open", { sessionId, path }),

  /** A newer signed release, or null when ORBIT is up to date. */
  async updateCheck(): Promise<UpdateInfo | null> {
    if (!runtime.isDesktop) return null;
    return call("update_check");
  },
  /** Download, verify, install and restart. Stops running agents first. */
  updateInstall: () => call<void>("update_install"),

  // Phone access (server over Tailscale + ntfy notifications)
  remoteInfo: () => call<RemoteInfo>("remote_info"),
  remoteSetEnabled: (enabled: boolean) => call<RemoteInfo>("remote_set_enabled", { enabled }),
  remoteResetKey: () => call<RemoteInfo>("remote_reset_key"),
  remoteSetNtfy: (on: boolean) => call<RemoteInfo>("remote_set_ntfy", { on }),
  async remoteNotify(title: string, message: string, sessionId?: string): Promise<void> {
    if (!runtime.isDesktop) return;
    return call("remote_notify", { title, message, sessionId });
  },
};

export interface RemoteInfo {
  enabled: boolean;
  running: boolean;
  port: number;
  tailscaleIp: string | null;
  pairUrl: string | null;
  qr: string | null;
  ntfyTopic: string;
  error: string | null;
}

export interface ImageRef {
  path: string;
  name: string;
  modified: number;
  bytes: number;
  source: "mentioned" | "created";
}

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  notes: string | null;
}

export interface OpenRequest {
  projectId: string;
  created: boolean;
}

export interface ShellIntegration {
  supported: boolean;
  enabled: boolean;
  stale: boolean;
  executable: string;
}

/** Subscribe to a backend event; a no-op in the browser preview. */
export async function on<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> {
  if (!runtime.isDesktop) return () => {};
  return listen<T>(event, (e) => handler(e.payload));
}

export async function pickFolder(defaultPath?: string): Promise<string | null> {
  if (!runtime.isDesktop) throw new Error(NEEDS_DESKTOP);
  const { open } = await import("@tauri-apps/plugin-dialog");
  const res = await open({ directory: true, multiple: false, defaultPath, title: "Choose a project folder" });
  return typeof res === "string" ? res : null;
}

export async function pickFile(title: string): Promise<string | null> {
  if (!runtime.isDesktop) throw new Error(NEEDS_DESKTOP);
  const { open } = await import("@tauri-apps/plugin-dialog");
  const res = await open({ directory: false, multiple: false, title, filters: [{ name: "Executable", extensions: ["exe", "cmd", "bat", "com"] }] });
  return typeof res === "string" ? res : null;
}
