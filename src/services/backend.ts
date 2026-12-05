/**
 * Data-access boundary between the UI and the ORBIT backend.
 *
 * Phase 1: the Rust backend has no data commands yet, so every loader returns
 * the isolated fixtures from `src/mocks` and reports `source: "preview"`.
 * Phase 2+ replaces each loader with a Tauri `invoke` call; UI code does not
 * change because it only talks to this module.
 */
import { isTauri } from "@tauri-apps/api/core";
import type { Agent, Project, Session, SessionEvent } from "@/types/domain";
import { mockAgents, mockEvents, mockProjects, mockSessions, mockTerminalTranscript } from "@/mocks/fixtures";

export type DataSource = "preview" | "native";

export interface WorkspaceSnapshot {
  source: DataSource;
  agents: Agent[];
  projects: Project[];
  sessions: Session[];
  events: SessionEvent[];
}

export const runtime = {
  /** True when running inside the Tauri desktop shell (vs. a plain browser tab). */
  isDesktop: isTauri(),
};

export async function loadWorkspace(): Promise<WorkspaceSnapshot> {
  return {
    source: "preview",
    agents: structuredClone(mockAgents),
    projects: structuredClone(mockProjects),
    sessions: structuredClone(mockSessions),
    events: structuredClone(mockEvents),
  };
}

export async function loadTranscript(sessionId: string): Promise<string[]> {
  return mockTerminalTranscript[sessionId] ?? [];
}
