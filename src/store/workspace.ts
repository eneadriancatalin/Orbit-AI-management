import { create } from "zustand";
import type { Agent, AppInfo, Project, Session, SessionEvent, SessionStatus, StartSessionInput, Worktree } from "@/types/domain";
import { api, on, pickFolder, runtime, type DataSource } from "@/services/backend";

interface WorkspaceState {
  loaded: boolean;
  error: string | null;
  source: DataSource;
  info: AppInfo | null;
  agents: Agent[];
  agentsDetecting: boolean;
  projects: Project[];
  sessions: Session[];
  events: SessionEvent[];
  worktrees: Worktree[];

  load: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshWorktrees: () => Promise<void>;
  detectAgents: () => Promise<void>;
  setAgents: (a: Agent[]) => void;
  addProject: (defaultPath?: string) => Promise<Project | null>;
  updateProject: (id: string, patch: { name?: string; pinned?: boolean }) => Promise<void>;
  removeProject: (id: string) => Promise<void>;
  startSession: (input: StartSessionInput) => Promise<Session>;
  resumeSession: (id: string, mode: "resume" | "continue" | "new") => Promise<Session>;
  stopSession: (id: string) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  renameSession: (id: string, title: string) => Promise<void>;
  upsertSession: (s: Session) => void;
}

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [item, ...list];
  const next = list.slice();
  next[i] = item;
  return next;
}

/** Terminal size estimate used before the xterm instance is measured. */
export function defaultTermSize() {
  return { cols: Math.max(80, Math.floor((window.innerWidth - 640) / 8)), rows: Math.max(24, Math.floor((window.innerHeight - 260) / 17)) };
}

let subscribed = false;

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  loaded: false,
  error: null,
  source: runtime.isDesktop ? "native" : "preview",
  info: null,
  agents: [],
  agentsDetecting: false,
  projects: [],
  sessions: [],
  events: [],
  worktrees: [],

  load: async () => {
    try {
      const [projects, sessions, events, worktrees, agents, info] = await Promise.all([
        api.projects(),
        api.sessions(),
        api.events(),
        api.worktrees(),
        api.agents(false),
        runtime.isDesktop ? api.appInfo() : Promise.resolve(null),
      ]);
      set({ projects, sessions, events, worktrees, agents, info, loaded: true, error: null });
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : String(e) });
    }
    if (!subscribed && runtime.isDesktop) {
      subscribed = true;
      void on<Session>("session-updated", (s) => get().upsertSession(s));
      void on<SessionEvent>("event-created", (ev) => set((st) => ({ events: [ev, ...st.events].slice(0, 2000) })));
      // Keep project Git badges fresh while ORBIT is open.
      window.setInterval(() => void get().refreshProjects(), 15_000);
    }
  },

  refreshProjects: async () => {
    try {
      set({ projects: await api.projects() });
    } catch {
      /* transient */
    }
  },

  refreshWorktrees: async () => set({ worktrees: await api.worktrees() }),

  detectAgents: async () => {
    set({ agentsDetecting: true });
    try {
      set({ agents: await api.agents(true) });
    } finally {
      set({ agentsDetecting: false });
    }
  },

  setAgents: (agents) => set({ agents }),

  addProject: async (defaultPath) => {
    const path = await pickFolder(defaultPath);
    if (!path) return null;
    const p = await api.addProject(path);
    set((s) => ({ projects: [...s.projects, p].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name)) }));
    return p;
  },

  updateProject: async (id, patch) => {
    const p = await api.updateProject(id, patch);
    set((s) => ({ projects: s.projects.map((x) => (x.id === id ? p : x)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name)) }));
  },

  removeProject: async (id) => {
    await api.removeProject(id);
    set((s) => ({ projects: s.projects.filter((p) => p.id !== id), sessions: s.sessions.filter((x) => x.projectId !== id) }));
  },

  startSession: async (input) => {
    const s = await api.startSession(input);
    get().upsertSession(s);
    if (input.useWorktree) void get().refreshWorktrees();
    return s;
  },

  resumeSession: async (id, mode) => {
    const { cols, rows } = defaultTermSize();
    const s = await api.resumeSession(id, mode, cols, rows);
    get().upsertSession(s);
    return s;
  },

  stopSession: (id) => api.stop(id),

  deleteSession: async (id) => {
    await api.deleteSession(id);
    set((s) => ({ sessions: s.sessions.filter((x) => x.id !== id), events: s.events.filter((e) => e.sessionId !== id) }));
  },

  renameSession: async (id, title) => {
    await api.renameSession(id, title);
    set((s) => ({ sessions: s.sessions.map((x) => (x.id === id ? { ...x, title } : x)) }));
  },

  upsertSession: (s) => set((st) => ({ sessions: upsert(st.sessions, s) })),
}));

/* ---------- selectors / derived helpers ---------- */

export const LIVE_STATUSES: SessionStatus[] = ["running", "waiting"];
export const isLive = (s: Session) => s.attached && (s.status === "running" || s.status === "waiting");

export function countByStatus(sessions: Session[]) {
  const c: Record<SessionStatus, number> = { running: 0, waiting: 0, error: 0, completed: 0, stopped: 0, idle: 0 };
  for (const s of sessions) c[s.status] = (c[s.status] ?? 0) + 1;
  return c;
}

export function indexById<T extends { id: string }>(items: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const i of items) out[i.id] = i;
  return out;
}
