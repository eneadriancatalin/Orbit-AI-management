import { create } from "zustand";
import type { Agent, AppInfo, Group, Project, Session, SessionEvent, SessionStatus, StartSessionInput, Worktree } from "@/types/domain";
import { api, on, pickFolder, runtime, type DataSource } from "@/services/backend";
import { notifyTransition } from "@/features/notify/notify";

interface WorkspaceState {
  loaded: boolean;
  error: string | null;
  source: DataSource;
  info: AppInfo | null;
  agents: Agent[];
  agentsDetecting: boolean;
  projects: Project[];
  groups: Group[];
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
  /** Create a group, or update one: name and exactly these member projects and subgroups. */
  saveGroup: (input: { id?: string; name: string; projectIds: string[]; childGroupIds?: string[]; parentId?: string | null }) => Promise<Group>;
  /** Save the sidebar order of sibling projects or groups (ids top to bottom). */
  reorder: (kind: "project" | "group", ids: string[]) => Promise<void>;
  /** Nest a group in another one, or move it to the top level (null). */
  setGroupParent: (id: string, parentId: string | null) => Promise<void>;
  deleteGroup: (id: string) => Promise<void>;
  setProjectGroup: (projectId: string, groupId: string | null) => Promise<void>;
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
  groups: [],
  sessions: [],
  events: [],
  worktrees: [],

  load: async () => {
    try {
      const [projects, groups, sessions, events, worktrees, agents, info] = await Promise.all([
        api.projects(),
        api.groups(),
        api.sessions(),
        api.events(),
        api.worktrees(),
        api.agents(false),
        runtime.isDesktop ? api.appInfo() : Promise.resolve(null),
      ]);
      set({ projects, groups, sessions, events, worktrees, agents, info, loaded: true, error: null });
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

  saveGroup: async ({ id, name, projectIds, childGroupIds = [], parentId = null }) => {
    let group: Group;
    if (id) {
      group = await api.renameGroup(id, name);
      for (const p of get().projects) {
        const want = projectIds.includes(p.id);
        if (want && p.groupId !== id) await api.setProjectGroup(p.id, id);
        if (!want && p.groupId === id) await api.setProjectGroup(p.id, null);
      }
      for (const g of get().groups) {
        if (g.id === id) continue;
        const want = childGroupIds.includes(g.id);
        if (want && g.parentId !== id) await api.setGroupParent(g.id, id);
        if (!want && g.parentId === id) await api.setGroupParent(g.id, null);
      }
    } else {
      group = await api.createGroup(name, projectIds, childGroupIds, parentId);
    }
    const [projects, groups] = await Promise.all([api.projects(), api.groups()]);
    set({ projects, groups });
    return group;
  },

  deleteGroup: async (id) => {
    await api.deleteGroup(id);
    const [projects, groups, sessions] = await Promise.all([api.projects(), api.groups(), api.sessions()]);
    set({ projects, groups, sessions });
  },

  reorder: async (kind, ids) => {
    const pos = new Map(ids.map((id, i) => [id, i]));
    const at = <T extends { id: string; sortOrder?: number }>(x: T): T => (pos.has(x.id) ? { ...x, sortOrder: pos.get(x.id) } : x);
    // Show the new order at once; the backend saves it.
    if (kind === "project") set((s) => ({ projects: s.projects.map(at) }));
    else set((s) => ({ groups: s.groups.map(at) }));
    await api.reorder(kind, ids);
  },

  setGroupParent: async (id, parentId) => {
    await api.setGroupParent(id, parentId);
    set({ groups: await api.groups() });
  },

  setProjectGroup: async (projectId, groupId) => {
    const p = await api.setProjectGroup(projectId, groupId);
    set((s) => ({ projects: s.projects.map((x) => (x.id === projectId ? p : x)) }));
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

  upsertSession: (s) => {
    const prev = get().sessions.find((x) => x.id === s.id);
    set((st) => ({ sessions: upsert(st.sessions, s) }));
    notifyTransition(prev, s);
  },
}));

/* ---------- selectors / derived helpers ---------- */

/** Live = the agent process runs: working, waiting for an answer, or done with its turn ("idle"). */
export const LIVE_STATUSES: SessionStatus[] = ["running", "waiting", "idle"];
export const isLive = (s: Session) => s.attached && LIVE_STATUSES.includes(s.status);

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
