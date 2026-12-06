/**
 * ORBIT domain model — mirrors the DTOs serialized by the Rust backend
 * (src-tauri/src/models.rs).
 */

export type AgentProvider = "claude-code" | "codex" | "gemini" | "opencode" | "custom";

export type SessionStatus = "running" | "waiting" | "error" | "completed" | "stopped" | "idle";

export type AgentInstallState = "installed" | "missing" | "broken" | "unknown";

export function installLabel(state: AgentInstallState): string {
  return state === "installed" ? "Installed" : state === "broken" ? "Broken install" : "Not found";
}

export interface AgentCapabilities {
  headless: boolean;
  structuredOutput: boolean;
  /** Can resume this exact conversation by id. */
  resume: boolean;
  /** Can continue the most recent conversation in a directory. */
  continueLast: boolean;
  interactive: boolean;
  modelSelection: boolean;
}

export interface AgentConfiguration {
  customPath?: string | null;
  extraArgs: string[];
  defaultModel?: string | null;
}

export interface Agent {
  id: string;
  provider: AgentProvider;
  name: string;
  executablePath: string | null;
  version: string | null;
  installState: AgentInstallState;
  capabilities: AgentCapabilities;
  installHint: string;
  docsUrl: string;
  configuration: AgentConfiguration;
  builtin: boolean;
  detectionError: string | null;
}

export interface GitStatusSummary {
  isRepo: boolean;
  branch: string | null;
  ahead: number;
  behind: number;
  modified: number;
  untracked: number;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  pinned: boolean;
  exists: boolean;
  git: GitStatusSummary;
  createdAt: string;
  updatedAt: string;
  /** The group this project belongs to, if any. */
  groupId?: string | null;
  /** Position among its siblings in the sidebar (manual order). */
  sortOrder?: number;
}

/** A stretch of time a session spent working or waiting for you. */
export interface ActivityInterval {
  sessionId: string;
  kind: "working" | "waiting";
  start: string;
  end: string;
}

/** A named set of projects (and nested groups); a group agent works across all of them. */
export interface Group {
  id: string;
  name: string;
  createdAt: string;
  /** The group this one is nested in, if any. */
  parentId?: string | null;
  /** Position among its sibling groups in the sidebar (manual order). */
  sortOrder?: number;
}

export interface ChangedFile {
  path: string;
  status: "M" | "A" | "D" | "R" | "?";
  additions: number;
  deletions: number;
}

export interface FileDiff {
  path: string;
  diff: string;
  binary: boolean;
  truncated: boolean;
}

/** "tool": what it is doing, e.g. "Bash: npm run build"; "permission": the tool it wants
 *  to run; "question": what it asks you. */
export interface SessionDetail {
  kind: "tool" | "permission" | "question";
  text: string;
}

export interface Session {
  id: string;
  projectId: string;
  /** Set for a group agent (it can see every project in the group). */
  groupId?: string | null;
  agentId: string;
  title: string;
  status: SessionStatus;
  workingDirectory: string;
  processId: number | null;
  gitBranch: string | null;
  baseBranch: string | null;
  worktreePath: string | null;
  model: string | null;
  initialPrompt: string | null;
  agentSessionId: string | null;
  exitCode: number | null;
  startedAt: string;
  endedAt: string | null;
  lastActivityAt: string;
  /** ORBIT currently owns a live PTY for this session. */
  attached: boolean;
  /** What a live agent is doing or asking right now, when it reports it (Claude Code). */
  detail?: SessionDetail | null;
  /** The agent can resume this exact conversation. */
  resumable: boolean;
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

export interface Worktree {
  id: string;
  projectId: string;
  sessionId: string | null;
  path: string;
  branch: string;
  createdAt: string;
  exists: boolean;
  dirty: boolean;
}

export interface AppInfo {
  version: string;
  os: string;
  arch: string;
  debug: boolean;
  dataDir: string;
  gitAvailable: boolean;
}

export interface StartSessionInput {
  projectId: string;
  groupId?: string;
  /** Open Claude's list of earlier conversations in this folder (VS Code, terminal…). */
  pickConversation?: boolean;
  agentId: string;
  title: string;
  prompt?: string;
  model?: string;
  useWorktree: boolean;
  branch?: string;
  baseBranch?: string;
  cols: number;
  rows: number;
}

export type Settings = Record<string, unknown>;
