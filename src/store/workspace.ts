import { create } from "zustand";
import type { Agent, Project, Session, SessionEvent, SessionStatus } from "@/types/domain";
import { loadWorkspace, type DataSource } from "@/services/backend";

interface WorkspaceState {
  loaded: boolean;
  error: string | null;
  source: DataSource;
  agents: Agent[];
  projects: Project[];
  sessions: Session[];
  events: SessionEvent[];
  load: () => Promise<void>;
}

export const useWorkspace = create<WorkspaceState>((set) => ({
  loaded: false,
  error: null,
  source: "preview",
  agents: [],
  projects: [],
  sessions: [],
  events: [],
  load: async () => {
    try {
      const snap = await loadWorkspace();
      set({ ...snap, loaded: true, error: null });
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : String(e) });
    }
  },
}));

/* ---------- selectors / derived helpers ---------- */

export const ACTIVE_STATUSES: SessionStatus[] = ["running", "waiting"];

export function countByStatus(sessions: Session[]) {
  const c: Record<SessionStatus, number> = { running: 0, waiting: 0, error: 0, completed: 0, idle: 0 };
  for (const s of sessions) c[s.status]++;
  return c;
}

export function indexById<T extends { id: string }>(items: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const i of items) out[i.id] = i;
  return out;
}
