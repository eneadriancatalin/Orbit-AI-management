import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Columns2, FileDiff, FolderOpen, GitBranch, History, Play, Plus, RotateCcw, Settings2, Square, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { Agent, Project, Session } from "@/types/domain";
import { useUI, type PaneLayout } from "@/store/ui";
import { defaultTermSize, isLive, useWorkspace } from "@/store/workspace";
import { duration, relativeTime } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/cn";
import { api } from "@/services/backend";
import { StatusDot } from "@/components/ui/status";
import { Button, IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tooltip } from "@/components/ui/overlays";
import { TerminalPane } from "@/features/terminal/TerminalPane";
import { ProjectIcon } from "./ProjectIcon";
import { disposeTerminal, resetTerminal } from "@/features/terminal/registry";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

function defaultAgent(agents: Agent[]) {
  return agents.find((a) => a.installState === "installed");
}

/** Start an agent in a project right away (no dialog) and show its tab. */
export async function quickStart(project: Project, prompt = "", agentId?: string) {
  const { agents, sessions, startSession } = useWorkspace.getState();
  const agent = agentId ? agents.find((a) => a.id === agentId) : defaultAgent(agents);
  if (!agent || agent.installState !== "installed") {
    toast.error("No agent is installed", { description: "Install Claude Code (or another CLI), then re-scan in Settings → Agents." });
    useUI.getState().navigate({ kind: "settings", section: "agents" });
    return;
  }
  const n = sessions.filter((s) => s.projectId === project.id).length + 1;
  const firstLine = prompt.trim().split("\n")[0];
  try {
    const s = await startSession({
      projectId: project.id,
      agentId: agent.id,
      title: firstLine ? firstLine.slice(0, 60) : `${agent.name} ${n}`,
      prompt: prompt.trim() || undefined,
      useWorktree: false,
      ...defaultTermSize(),
    });
    useUI.getState().openSession(s.id);
  } catch (e) {
    err(e);
  }
}

function Tab({ session, active, visible, onClose }: { session: Session; active: boolean; visible?: boolean; onClose: () => void }) {
  const openSession = useUI((s) => s.openSession);
  return (
    <div
      onClick={() => openSession(session.id)}
      onAuxClick={(e) => e.button === 1 && onClose()}
      title={session.initialPrompt ?? session.title}
      className={cn(
        "group flex h-8 max-w-[240px] shrink-0 cursor-default items-center gap-2 rounded-md px-2.5 text-label-13 transition-colors",
        active ? "bg-gray-a300 text-gray-1000" : visible ? "bg-gray-a100 text-gray-1000" : "text-gray-900 hover:bg-gray-a100 hover:text-gray-1000",
      )}
    >
      <StatusDot status={session.status} className="size-1.5" />
      <span className="truncate">{session.title}</span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className={cn("rounded p-0.5 text-gray-800 hover:bg-gray-a300 hover:text-gray-1000", !active && "opacity-0 group-hover:opacity-100")}
        aria-label="Close tab"
      >
        <X className="size-3" />
      </button>
    </div>
  );
}

/** Shown when a session's process has ended. */
function EndedBar({ session }: { session: Session }) {
  const resumeSession = useWorkspace((s) => s.resumeSession);
  const relaunch = async (mode: "resume" | "continue" | "new") => {
    try {
      resetTerminal(session.id);
      await resumeSession(session.id, mode);
    } catch (e) {
      err(e);
    }
  };
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-gray-a400 bg-bg-200 px-4 py-2.5 text-label-13 text-gray-900">
      <span>{session.status === "error" ? `The agent exited with an error (code ${session.exitCode ?? "?"}).` : "This session has ended."}</span>
      <div className="flex gap-2">
        {session.resumable ? (
          <Button size="small" variant="primary" prefix={<History className="size-3.5" />} onClick={() => void relaunch("resume")}>
            Resume conversation
          </Button>
        ) : (
          <Button size="small" variant="primary" prefix={<RotateCcw className="size-3.5" />} onClick={() => void relaunch("continue")}>
            Continue
          </Button>
        )}
        <Button size="small" prefix={<Play className="size-3.5" />} onClick={() => void relaunch("new")}>
          Start fresh
        </Button>
      </div>
    </div>
  );
}

function StartPanel({ project, history }: { project: Project; history: Session[] }) {
  const agents = useWorkspace((s) => s.agents);
  const installed = agents.filter((a) => a.installState === "installed");
  const [agentId, setAgentId] = useState(installed[0]?.id ?? "");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const openSession = useUI((s) => s.openSession);
  const now = useNow(30_000);
  const agent = installed.find((a) => a.id === agentId) ?? installed[0];

  const start = async () => {
    setBusy(true);
    await quickStart(project, prompt, agent?.id);
    setBusy(false);
  };

  return (
    <div className="flex h-full justify-center overflow-y-auto px-6">
      <div className="flex w-full max-w-[640px] flex-col gap-8 py-[10vh]">
        <div>
          <h2 className="text-heading-24">What should the agent do?</h2>
          <p className="mt-1 text-copy-14 text-gray-900">Runs in {project.path}</p>
        </div>
        <div className="rounded-lg bg-bg-100 shadow-border focus-within:shadow-focus">
          <textarea
            autoFocus
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              // Enter starts; Shift+Enter adds a new line. Ignore Enter while an IME is composing.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!busy) void start();
              }
            }}
            placeholder="Describe the task and press Enter… (Shift+Enter for a new line, or leave empty and just start)"
            className="block w-full resize-none rounded-t-lg bg-transparent px-4 py-3 text-copy-14 text-gray-1000 outline-none placeholder:text-gray-700"
          />
          <div className="flex items-center justify-between border-t border-gray-a300 px-3 py-2">
            {installed.length > 1 ? (
              <Menu>
                <MenuTrigger asChild>
                  <Button size="small" variant="tertiary" suffix={<ChevronDown className="size-3.5" />}>
                    {agent?.name}
                  </Button>
                </MenuTrigger>
                <MenuContent align="start">
                  {installed.map((a) => (
                    <MenuItem key={a.id} onSelect={() => setAgentId(a.id)}>
                      {a.name}
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
            ) : (
              <span className="px-1 text-label-13 text-gray-900">{agent ? agent.name : "No agent installed"}</span>
            )}
            <Button variant="primary" loading={busy} disabled={!agent} prefix={<Play className="size-3.5" />} onClick={() => void start()}>
              Start
            </Button>
          </div>
        </div>

        {history.length > 0 && (
          <div>
            <div className="mb-2 text-label-13 font-medium text-gray-900">Earlier sessions</div>
            <div className="overflow-hidden rounded-lg bg-bg-100 shadow-border">
              {history.slice(0, 8).map((s) => (
                <button
                  key={s.id}
                  onClick={() => openSession(s.id)}
                  className="flex h-11 w-full items-center gap-3 border-b border-gray-a300 px-4 text-left text-label-14 last:border-b-0 hover:bg-gray-a100"
                >
                  <StatusDot status={s.status} />
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  <span className="tabular text-label-12 text-gray-800">{relativeTime(s.lastActivityAt, now)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const STATUS_TEXT: Record<Session["status"], { label: string; tone: string }> = {
  running: { label: "Working…", tone: "text-green-900" },
  waiting: { label: "Waiting for you", tone: "text-amber-900" },
  idle: { label: "Idle", tone: "text-gray-900" },
  completed: { label: "Finished", tone: "text-gray-900" },
  stopped: { label: "Stopped", tone: "text-gray-900" },
  error: { label: "Exited with an error", tone: "text-red-900" },
};

function Pane({
  project,
  session,
  history,
  focused,
  split,
  onFocus,
  onClosePane,
}: {
  project: Project;
  session?: Session;
  history: Session[];
  focused: boolean;
  split: boolean;
  onFocus: () => void;
  onClosePane: () => void;
}) {
  const now = useNow(1000);
  const st = session ? STATUS_TEXT[session.status] : null;
  return (
    <section
      onMouseDownCapture={onFocus}
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col",
        split && "rounded-md shadow-border",
        split && focused && "shadow-[0_0_0_1px_var(--ds-gray-alpha-600)]",
      )}
    >
      {(split || session) && (
        <div className={cn("flex h-9 shrink-0 items-center gap-2 border-b border-gray-a300 px-3 text-label-13", split && !focused && "opacity-70")}>
          {session ? (
            <>
              <StatusDot status={session.status} />
              <span className="min-w-0 truncate font-medium text-gray-1000" title={session.initialPrompt ?? session.title}>
                {session.title}
              </span>
              <span className={cn("shrink-0", st!.tone)}>{st!.label}</span>
              <span className="tabular shrink-0 text-gray-800">{duration(session.startedAt, session.endedAt, now)}</span>
            </>
          ) : (
            <span className="text-gray-900">New agent</span>
          )}
          <span className="flex-1" />
          {split && (
            <Tooltip content="Close this pane (the session keeps running)">
              <IconButton size="tiny" onClick={onClosePane} aria-label="Close pane">
                <X className="size-3.5" />
              </IconButton>
            </Tooltip>
          )}
        </div>
      )}
      {session ? (
        <>
          <div className="min-h-0 flex-1 px-1 pt-1">
            <TerminalPane key={session.id} sessionId={session.id} />
          </div>
          {!isLive(session) && <EndedBar session={session} />}
        </>
      ) : (
        <StartPanel project={project} history={history} />
      )}
    </section>
  );
}

export function ProjectView({ projectId, sessionId, fresh }: { projectId: string; sessionId?: string; fresh?: boolean }) {
  const project = useWorkspace((s) => s.projects.find((p) => p.id === projectId));
  const sessions = useWorkspace((s) => s.sessions);
  const { stopSession, deleteSession } = useWorkspace.getState();
  const openTerminals = useUI((s) => s.openTerminals);
  const lastTab = useUI((s) => s.lastTab[projectId]);
  const storedLayout = useUI((s) => s.layouts[projectId]);
  const route = useUI((s) => s.route);
  const { closeTerminal, setLastTab, setLayout, openDiff, ask, navigate } = useUI.getState();

  const mine = useMemo(() => sessions.filter((s) => s.projectId === projectId), [sessions, projectId]);
  const tabs = useMemo(
    () => mine.filter((s) => isLive(s) || openTerminals.includes(s.id)).sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
    [mine, openTerminals],
  );
  const history = useMemo(() => [...mine].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt)), [mine]);
  const exists = (id: string | null | undefined) => !!id && mine.some((s) => s.id === id);

  // The saved layout for this project (panes pointing at deleted sessions become empty).
  const layout: PaneLayout = useMemo(() => {
    const base = storedLayout ?? { panes: [exists(lastTab) ? lastTab! : (tabs.filter(isLive).at(-1)?.id ?? null)], focus: 0 };
    const panes = base.panes.map((id) => (exists(id) ? id : null));
    return { panes: panes.length ? panes : [null], focus: Math.min(base.focus, Math.max(0, panes.length - 1)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedLayout, lastTab, mine]);
  const split = layout.panes.length > 1;
  const save = (l: PaneLayout) => setLayout(projectId, l);

  // Route → layout: an opened session goes to the focused pane (or focuses the pane already showing it);
  // "fresh" turns the focused pane into the start panel.
  const routeKey = JSON.stringify(route);
  useEffect(() => {
    if (sessionId && exists(sessionId)) {
      const at = layout.panes.indexOf(sessionId);
      if (at >= 0) {
        if (at !== layout.focus) save({ ...layout, focus: at });
      } else {
        const panes = [...layout.panes];
        panes[layout.focus] = sessionId;
        save({ ...layout, panes });
      }
      setLastTab(projectId, sessionId);
    } else if (fresh && layout.panes[layout.focus] !== null) {
      const panes = [...layout.panes];
      panes[layout.focus] = null;
      save({ ...layout, panes });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  if (!project) return null;

  const focusedId = layout.panes[layout.focus] ?? undefined;
  const focusedSession = mine.find((s) => s.id === focusedId);

  const setFocus = (i: number) => {
    if (i === layout.focus) return;
    save({ ...layout, focus: i });
    const id = layout.panes[i];
    if (id) setLastTab(projectId, id);
  };

  const toggleSplit = () => {
    if (split) {
      save({ panes: [layout.panes[layout.focus]], focus: 0 });
    } else {
      // Second pane: the next open tab not already shown, else the start panel.
      const other = tabs.find((t) => t.id !== layout.panes[0])?.id ?? null;
      save({ panes: [layout.panes[0], other], focus: 1 });
    }
  };

  const closePane = (i: number) => {
    const panes = layout.panes.filter((_, j) => j !== i);
    save({ panes, focus: 0 });
  };

  const closeTab = async (s: Session) => {
    if (isLive(s)) {
      const ok = await ask({
        title: `Stop “${s.title}”?`,
        description: "Closing a running tab stops the agent (Ctrl+C, then its process tree ends). Files are not touched. You can resume the conversation later.",
        confirmLabel: "Stop and close",
        danger: true,
      });
      if (!ok) return;
      await stopSession(s.id).catch(err);
    }
    closeTerminal(s.id, projectId);
    if (route.kind === "session" && route.sessionId === s.id) navigate({ kind: "project", projectId });
  };

  const removeHistory = async (s: Session) => {
    const ok = await ask({ title: "Delete this session?", description: "Removes it and its saved output from ORBIT. Project files are not touched.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await deleteSession(s.id);
      closeTerminal(s.id, projectId);
      disposeTerminal(s.id);
      navigate({ kind: "project", projectId });
    } catch (e) {
      err(e);
    }
  };

  const g = project.git;
  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-100">
      {/* Project bar + tabs */}
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-gray-a400 px-3">
        <div className="flex min-w-0 shrink-0 items-center gap-2 pl-1">
          <ProjectIcon project={project} />
          <span className="max-w-[220px] truncate text-label-14 font-medium">{project.name}</span>
          {g.isRepo && g.branch && (
            <span className="flex items-center gap-1 font-mono text-[11px] text-gray-900">
              <GitBranch className="size-3" />
              {g.branch}
              {g.modified + g.untracked > 0 && <span className="text-amber-900">· {g.modified + g.untracked} changed</span>}
            </span>
          )}
        </div>
        <div className="h-5 w-px shrink-0 bg-gray-a400" />
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map((s) => (
            <Tab key={s.id} session={s} active={s.id === focusedId} visible={layout.panes.includes(s.id)} onClose={() => void closeTab(s)} />
          ))}
          {focusedSession && !tabs.some((t) => t.id === focusedSession.id) && <Tab session={focusedSession} active onClose={() => void closeTab(focusedSession)} />}
          <Tooltip content="New agent" shortcut="Ctrl N">
            <IconButton size="tiny" className="shrink-0" onClick={() => navigate({ kind: "project", projectId, fresh: true })} aria-label="New agent">
              <Plus className="size-4" />
            </IconButton>
          </Tooltip>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Tooltip content={split ? "Back to one pane" : "Split: two sessions side by side"}>
            <IconButton active={split} onClick={toggleSplit} aria-label="Toggle split view">
              <Columns2 className="size-4" />
            </IconButton>
          </Tooltip>
          {focusedSession && g.isRepo && (
            <Button size="small" variant="tertiary" prefix={<FileDiff className="size-4" />} onClick={() => openDiff(focusedSession.id)}>
              Changes
            </Button>
          )}
          <Tooltip content="Open folder">
            <IconButton onClick={() => void api.openFolder({ projectId }).catch(err)} aria-label="Open folder">
              <FolderOpen className="size-4" />
            </IconButton>
          </Tooltip>
          {focusedSession && (
            <Menu>
              <MenuTrigger asChild>
                <IconButton aria-label="Session options">
                  <Settings2 className="size-4" />
                </IconButton>
              </MenuTrigger>
              <MenuContent align="end">
                {isLive(focusedSession) ? (
                  <MenuItem icon={<Square />} danger onSelect={() => void closeTab(focusedSession)}>
                    Stop session
                  </MenuItem>
                ) : (
                  <MenuItem icon={<Trash2 />} danger onSelect={() => void removeHistory(focusedSession)}>
                    Delete session
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem icon={<Plus />} onSelect={() => useUI.getState().openNewSession({ projectId })}>
                  New session with options…
                </MenuItem>
              </MenuContent>
            </Menu>
          )}
        </div>
      </div>

      {/* Panes */}
      <div className={cn("flex min-h-0 flex-1", split && "gap-2 p-2")}>
        {layout.panes.map((id, i) => (
          <Pane
            key={i}
            project={project}
            session={mine.find((s) => s.id === id)}
            history={history}
            focused={i === layout.focus}
            split={split}
            onFocus={() => setFocus(i)}
            onClosePane={() => closePane(i)}
          />
        ))}
      </div>
    </div>
  );
}
