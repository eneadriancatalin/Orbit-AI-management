/**
 * ORBIT domain model.
 * Shapes intentionally mirror the SQLite schema (Project, Agent, Session,
 * SessionEvent, Worktree) so the Rust backend can serialize straight into them.
 */

export type AgentProvider = "claude-code" | "codex" | "gemini" | "opencode" | "custom";

export type SessionStatus = "running" | "waiting" | "error" | "completed" | "idle";

export type AgentInstallState = "installed" | "missing" | "unknown";

export interface Agent {
  id: string;
  provider: AgentProvider;
  name: string;
  executablePath: string | null;
  version: string | null;
  installState: AgentInstallState;
  /** Capabilities differ per CLI — never assume parity. */
  capabilities: AgentCapabilities;
}

export interface AgentCapabilities {
  /** Supports a non-interactive / headless run mode. */
  headless: boolean;
  /** Emits machine-readable structured output (e.g. JSON / stream-json). */
  structuredOutput: boolean;
  /** Has a supported mechanism to resume a prior conversation. */
  resume: boolean;
  /** Can be driven interactively through a PTY. */
  interactive: boolean;
}

export interface GitStatusSummary {
  branch: string | null;
  ahead: number;
  behind: number;
  modified: number;
  untracked: number;
  isRepo: boolean;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  git: GitStatusSummary;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChangedFile {
  path: string;
  status: "M" | "A" | "D" | "R" | "?";
  additions: number;
  deletions: number;
}

export interface Session {
  id: string;
  projectId: string;
  agentId: string;
  title: string;
  currentTask: string | null;
  status: SessionStatus;
  workingDirectory: string;
  processId: number | null;
  gitBranch: string | null;
  worktreePath: string | null;
  model: string | null;
  /** 0..1 fraction of context window used, when the agent reports it. */
  contextUsage: number | null;
  startedAt: string;
  endedAt: string | null;
  lastActivityAt: string;
  changedFiles: ChangedFile[];
}

export type SessionEventType =
  | "session.started"
  | "session.completed"
  | "session.waiting"
  | "session.error"
  | "session.stopped"
  | "files.modified"
  | "git.branch_created"
  | "git.worktree_created";

export interface SessionEvent {
  id: string;
  sessionId: string;
  type: SessionEventType;
  content: string;
  timestamp: string;
}
