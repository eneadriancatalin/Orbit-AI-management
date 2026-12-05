/**
 * BROWSER-PREVIEW FIXTURES.
 *
 * Used only when the UI runs in a plain browser tab (`npm run dev`) where no
 * Rust backend exists. The desktop app never loads this module. Only
 * `src/services/backend.ts` may import it; the UI shows a "Preview data"
 * badge whenever these fixtures are the data source.
 */
import type { ActivityInterval, Agent, AgentCapabilities, Group, Project, Session, SessionEvent } from "@/types/domain";

const now = Date.now();
const ago = (min: number) => new Date(now - min * 60_000).toISOString();
const caps = (resume: boolean): AgentCapabilities => ({
  headless: true,
  structuredOutput: true,
  resume,
  continueLast: true,
  interactive: true,
  modelSelection: true,
});
const agent = (id: Agent["provider"], name: string, installed: boolean, resume: boolean): Agent => ({
  id,
  provider: id,
  name,
  executablePath: installed ? `C:/Users/you/AppData/Roaming/npm/${id}.cmd` : null,
  version: installed ? "2.1.0" : null,
  installState: installed ? "installed" : "missing",
  capabilities: caps(resume),
  installHint: `npm install -g ${id}`,
  docsUrl: "",
  configuration: { extraArgs: [] },
  builtin: true,
  detectionError: null,
});

export const mockAgents: Agent[] = [
  agent("claude-code", "Claude Code", true, true),
  agent("codex", "Codex", false, false),
  agent("gemini", "Gemini CLI", false, false),
  agent("opencode", "OpenCode", false, false),
];

const project = (id: string, name: string, path: string, branch: string | null, modified = 0): Project => ({
  id,
  name,
  path,
  pinned: false,
  exists: true,
  git: { isRepo: branch !== null, branch, ahead: 0, behind: 0, modified, untracked: 0 },
  createdAt: ago(60 * 24),
  updatedAt: ago(10),
});

export const mockProjects: Project[] = [
  project("proj-orbit", "orbit", "D:/work/orbit", "main", 4),
  project("proj-billing", "billing-service", "D:/work/billing-service", "feat/invoices-v2", 2),
  project("proj-scripts", "ops-scripts", "D:/work/ops-scripts", null),
  { ...project("proj-shop", "shop.example.com", "D:/sites/shop", "main", 1), groupId: "grp-sites" },
  { ...project("proj-blog", "blog.example.com", "D:/sites/blog", "main"), groupId: "grp-sites" },
  { ...project("proj-docs", "docs.example.com", "D:/sites/docs", "main"), groupId: "grp-sites" },
];

export const mockGroups: Group[] = [{ id: "grp-sites", name: "Satellite sites", createdAt: ago(5000) }];

const session = (
  id: string,
  projectId: string,
  agentId: string,
  title: string,
  status: Session["status"],
  startedMin: number,
  extra: Partial<Session> = {},
): Session => ({
  id,
  projectId,
  agentId,
  title,
  status,
  workingDirectory: "D:/work/" + projectId.replace("proj-", ""),
  processId: status === "running" || status === "waiting" ? 1000 : null,
  gitBranch: "main",
  baseBranch: null,
  worktreePath: null,
  model: null,
  initialPrompt: null,
  agentSessionId: null,
  exitCode: null,
  startedAt: ago(startedMin),
  endedAt: status === "running" || status === "waiting" ? null : ago(startedMin - 20),
  lastActivityAt: ago(status === "running" ? 0.2 : startedMin - 20),
  attached: status === "running" || status === "waiting",
  resumable: false,
  ...extra,
});

export const mockSessions: Session[] = [
  session("ses-1", "proj-orbit", "claude-code", "Session manager refactor", "running", 38, {
    initialPrompt: "Extract the PTY lifecycle into a ProcessManager",
    gitBranch: "orbit/session-manager",
    model: "claude-opus-5-5",
  }),
  session("ses-2", "proj-billing", "claude-code", "Invoice PDF rendering", "waiting", 92, {
    initialPrompt: "Render invoices to PDF",
    gitBranch: "feat/invoices-v2",
  }),
  session("ses-3", "proj-billing", "claude-code", "Fix flaky webhook test", "error", 140, { exitCode: 101 }),
  session("ses-4", "proj-orbit", "claude-code", "Command palette", "completed", 300),
  session("ses-5", "proj-blog", "claude-code", "Check all sites share the same structure", "running", 12, { groupId: "grp-sites" }),
];

export const mockEvents: SessionEvent[] = [
  { id: "1", sessionId: "ses-2", type: "session.waiting", content: "Agent is idle — likely waiting for your input", timestamp: ago(6) },
  { id: "2", sessionId: "ses-1", type: "session.started", content: "Claude Code started", timestamp: ago(38) },
  { id: "3", sessionId: "ses-3", type: "session.error", content: "Process exited with code 101", timestamp: ago(120) },
  { id: "4", sessionId: "ses-4", type: "session.completed", content: "Process exited normally after 20m 00s", timestamp: ago(280) },
];

export const mockTerminalTranscript: Record<string, string[]> = {
  "ses-5": [
    "[2m$ claude --add-dir=D:/sites/docs --add-dir=D:/sites/shop[0m",
    "",
    "[1m> Check that all projects have the same structure and list the differences[0m",
    "",
    "[32m●[0m Listing D:/sites/blog, D:/sites/docs, D:/sites/shop",
    "[32m●[0m Comparing package.json, next.config.ts, src/app/",
    "",
    "  [1mSame in all 3:[0m src/app layout, tailwind config, eslint setup",
    "",
    "  [1mDifferences:[0m",
    "  [33m•[0m shop.example.com has [36msrc/lib/cart.ts[0m (only there, expected)",
    "  [33m•[0m docs.example.com is missing [36mpublic/robots.txt[0m",
    "  [33m•[0m blog.example.com uses next 15.2, the others 15.4",
    "",
    "[33m●[0m Want me to add robots.txt to docs and align the next version?",
  ],
  "ses-1": ["\x1b[2m$ claude\x1b[0m", "", "\x1b[32m●\x1b[0m Reading src-tauri/src/lib.rs", "\x1b[33m●\x1b[0m Running cargo check …"],
};

/** Two weeks of plausible working/waiting stretches for the preview dashboard. */
export function mockActivity(): ActivityInterval[] {
  const out: ActivityInterval[] = [];
  const ids = ["ses-1", "ses-2", "ses-3", "ses-4", "ses-5"];
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let d = 13; d >= 0; d--) {
    const day = new Date();
    day.setHours(9, 0, 0, 0);
    day.setDate(day.getDate() - d);
    if (day.getDay() === 0 || day.getDay() === 6) continue;
    let t = day.getTime() + rnd() * 3600e3;
    const blocks = 2 + Math.floor(rnd() * 5);
    for (let b = 0; b < blocks; b++) {
      const sid = ids[Math.floor(rnd() * ids.length)];
      const work = (15 + rnd() * 70) * 60e3;
      const wait = (3 + rnd() * 25) * 60e3;
      if (t + work > Date.now()) break;
      out.push({ sessionId: sid, kind: "working", start: new Date(t).toISOString(), end: new Date(t + work).toISOString() });
      out.push({ sessionId: sid, kind: "waiting", start: new Date(t + work).toISOString(), end: new Date(t + work + wait).toISOString() });
      t += work + wait + rnd() * 40 * 60e3;
    }
  }
  return out;
}
