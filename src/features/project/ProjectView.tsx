import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Columns2,
  Globe,
  ImageIcon,
  FileDiff,
  FolderOpen,
  GitBranch,
  History,
  Layers,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { Agent, Group, Project, Session } from "@/types/domain";
import { allMembers, ancestors } from "@/lib/groups";
import { useUI, type PaneLayout } from "@/store/ui";
import { defaultTermSize, isLive, useWorkspace } from "@/store/workspace";
import { duration, relativeTime } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { useSettings } from "@/store/settings";
import { cn } from "@/lib/cn";
import { tr, useT } from "@/lib/i18n";
import { api } from "@/services/backend";
import { StatusDot } from "@/components/ui/status";
import { Button, IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tooltip } from "@/components/ui/overlays";
import { TerminalPane } from "@/features/terminal/TerminalPane";
import { ImagesPanel, useSessionImages } from "@/features/images/Images";
import { useFreeProjectId } from "@/features/free/free";
import { ProjectIcon } from "./ProjectIcon";
import { disposeTerminal, getTerminal, releaseTerminal, resetTerminal, syncSize } from "@/features/terminal/registry";
import { BroadcastDialog, groupAgents } from "./BroadcastDialog";
import { pastedImage } from "@/lib/pasteImage";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

/** What a view works on: one project, or a group of projects. */
export type Scope = { kind: "project"; project: Project } | { kind: "group"; group: Group; members: Project[] };

const inScope = (s: Scope, x: Session) => (s.kind === "project" ? x.projectId === s.project.id && !x.groupId : x.groupId === s.group.id);
const freshRoute = (s: Scope) => (s.kind === "project" ? { kind: "project" as const, projectId: s.project.id, fresh: true } : { kind: "group" as const, groupId: s.group.id, fresh: true });

function defaultAgent(agents: Agent[]) {
  return agents.find((a) => a.installState === "installed");
}

/** Start an agent in a project right away (no dialog) and show its tab. */
export async function quickStart(project: Project, prompt = "", agentId?: string) {
  return startIn({ kind: "project", project }, prompt, agentId);
}

/** Start an agent for a project or a group (one agent across all the group's folders). */
export async function startIn(scope: Scope, prompt = "", agentId?: string, pickConversation = false, open = true): Promise<boolean> {
  const { agents, sessions, startSession } = useWorkspace.getState();
  const agent = agentId ? agents.find((a) => a.id === agentId) : defaultAgent(agents);
  if (!agent || agent.installState !== "installed") {
    toast.error(tr("No agent is installed"), { description: tr("Install Claude Code (or another CLI), then re-scan in Settings → Agents.") });
    useUI.getState().navigate({ kind: "settings", section: "agents" });
    return false;
  }
  if (scope.kind === "group" && scope.members.length === 0) {
    toast.error(tr("This group has no projects yet"), { description: tr("Right-click the group → Edit group to add some.") });
    return false;
  }
  const n = sessions.filter((s) => inScope(scope, s)).length + 1;
  const firstLine = prompt.trim().split("\n")[0];
  try {
    const s = await startSession({
      projectId: scope.kind === "project" ? scope.project.id : scope.members[0].id,
      groupId: scope.kind === "group" ? scope.group.id : undefined,
      agentId: agent.id,
      title: pickConversation ? tr("Earlier conversation") : firstLine ? firstLine.slice(0, 60) : `${agent.name} ${n}`,
      prompt: pickConversation ? undefined : prompt.trim() || undefined,
      pickConversation,
      useWorktree: false,
      ...defaultTermSize(),
    });
    // The terminal answers the agent's start-up queries (cursor position),
    // so it must exist even when the session isn't shown yet.
    getTerminal(s.id);
    if (open) useUI.getState().openSession(s.id);
    return true;
  } catch (e) {
    err(e);
    return false;
  }
}

/** Same task, one separate agent in each project of a group (in parallel). */
async function startEach(members: Project[], prompt: string, agentId?: string) {
  let ok = 0;
  for (const p of members) if (await startIn({ kind: "project", project: p }, prompt, agentId, false, false)) ok++;
  if (ok) {
    toast.success(ok > 1 ? tr("Started {n} agents, one per project", { n: ok }) : tr("Started 1 agent"), { description: tr("Follow them on the Dashboard or under each project in the sidebar.") });
    useUI.getState().navigate({ kind: "dashboard" });
  }
}

function Tab({ session, active, visible, onClose }: { session: Session; active: boolean; visible?: boolean; onClose: () => void }) {
  const openSession = useUI((s) => s.openSession);
  const t = useT();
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
        aria-label={t("Close tab")}
      >
        <X className="size-3" />
      </button>
    </div>
  );
}

/** Shown when a session's process has ended. */
function EndedBar({ session }: { session: Session }) {
  const resumeSession = useWorkspace((s) => s.resumeSession);
  const t = useT();
  // The process is gone: let the wheel scroll the history again.
  useEffect(() => releaseTerminal(session.id), [session.id]);
  const relaunch = async (mode: "resume" | "continue" | "new") => {
    try {
      resetTerminal(session.id);
      await resumeSession(session.id, mode);
      syncSize(session.id);
    } catch (e) {
      err(e);
    }
  };
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-gray-a400 bg-bg-200 px-4 py-2.5 text-label-13 text-gray-900">
      <span>{session.status === "error" ? t("The agent exited with an error (code {code}).", { code: session.exitCode ?? "?" }) : t("This session has ended.")}</span>
      <div className="flex gap-2">
        {session.resumable ? (
          <Button size="small" variant="primary" prefix={<History className="size-3.5" />} onClick={() => void relaunch("resume")}>
            {t("Resume conversation")}
          </Button>
        ) : (
          <Button size="small" variant="primary" prefix={<RotateCcw className="size-3.5" />} onClick={() => void relaunch("continue")}>
            {t("Continue")}
          </Button>
        )}
        <Button size="small" prefix={<Play className="size-3.5" />} onClick={() => void relaunch("new")}>
          {t("Start fresh")}
        </Button>
      </div>
    </div>
  );
}

const PROJECT_IDEAS = ["Explain how this project is structured", "Review my uncommitted changes", "Find and fix the build or lint errors", "Update the dependencies safely"];
const GROUP_IDEAS = [
  "Check that all projects have the same structure and list the differences",
  "Compare the config files across these projects",
  "Apply the same change in every project",
  "Find code that is duplicated across these projects",
];

/** The group choice: one agent across every folder, or one agent per project. */
function ModeCard({ active, icon, title, text, onClick }: { active: boolean; icon: ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-start gap-3 rounded-xl px-4 py-3 text-left transition-shadow",
        active ? "bg-blue-700/10 shadow-[0_0_0_1.5px_var(--ds-blue-700)]" : "bg-bg-100 shadow-border hover:shadow-[0_0_0_1px_var(--ds-gray-alpha-500)]",
      )}
    >
      <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", active ? "bg-blue-700 text-white" : "bg-gray-a200 text-gray-900")}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-label-14 font-medium text-gray-1000">{title}</span>
        <span className="mt-0.5 block text-label-12 text-gray-900">{text}</span>
      </span>
    </button>
  );
}

function StartPanel({ scope, history }: { scope: Scope; history: Session[] }) {
  const t = useT();
  const agents = useWorkspace((s) => s.agents);
  const installed = agents.filter((a) => a.installState === "installed");
  const [agentId, setAgentId] = useState(installed[0]?.id ?? "");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const openSession = useUI((s) => s.openSession);
  const now = useNow(30_000);
  const agent = installed.find((a) => a.id === agentId) ?? installed[0];
  const group = scope.kind === "group";
  const freeId = useFreeProjectId();
  const free = scope.kind === "project" && freeId === scope.project.id;
  const [each, setEach] = useState(false);
  const key = scope.kind === "project" ? scope.project.id : `group:${scope.group.id}`;
  const saved = useSettings((s) => s.values["prompts.saved"]);
  const mySaved = saved.filter((p) => p.scope === "all" || p.scope === key);
  const savePrompt = (forAll: boolean) => {
    const text = prompt.trim();
    if (!text || saved.some((p) => p.text === text && p.scope === (forAll ? "all" : key))) return;
    void useSettings
      .getState()
      .set("prompts.saved", [...saved, { id: crypto.randomUUID(), text, scope: forAll ? "all" : key }])
      .then(() => toast.success(tr("Prompt saved")))
      .catch(err);
  };
  const removePrompt = (id: string) => void useSettings.getState().set("prompts.saved", saved.filter((p) => p.id !== id)).catch(err);

  const start = async (text = prompt) => {
    setBusy(true);
    if (scope.kind === "group" && each) {
      if (!text.trim()) toast.error(tr("Write the task first: each project gets its own agent with it."));
      else await startEach(scope.members, text, agent?.id);
    } else await startIn(scope, text, agent?.id);
    setBusy(false);
  };
  const pick = async () => {
    setBusy(true);
    await startIn(scope, "", agent?.id, true);
    setBusy(false);
  };

  return (
    <div className="flex h-full justify-center overflow-y-auto px-6">
      <div className="flex w-full max-w-[720px] flex-col gap-6 py-[7vh]">
        <div>
          <h2 className="text-heading-24">{group ? t("What should the agent do across {name}?", { name: scope.group.name }) : t("What should the agent do?")}</h2>
          {group ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {scope.members.map((p) => (
                <span key={p.id} className="flex h-7 items-center gap-1.5 rounded-full bg-gray-a100 px-2.5 text-label-12 text-gray-1000 shadow-border">
                  <ProjectIcon project={p} className="size-3.5" />
                  {p.name}
                </span>
              ))}
              {scope.members.length === 0 && <span className="text-copy-14 text-gray-900">{t("No projects in this group yet.")}</span>}
            </div>
          ) : (
            <p className="mt-1 font-mono text-[12px] text-gray-900">{scope.project.path}</p>
          )}
        </div>

        {group && (
          <div className="grid grid-cols-2 gap-2">
            <ModeCard
              active={!each}
              icon={<Layers className="size-4" />}
              title={t("One agent for the whole group")}
              text={t("Sees every project at once. Good for comparing them, e.g. “check they have the same structure”.")}
              onClick={() => setEach(false)}
            />
            <ModeCard
              active={each}
              icon={<Copy className="size-4" />}
              title={t("One agent in each project")}
              text={t("The same task, {n} separate agents working in parallel.", { n: scope.members.length })}
              onClick={() => setEach(true)}
            />
          </div>
        )}

        <div className="rounded-xl bg-bg-100 shadow-border transition-shadow focus-within:shadow-focus">
          <textarea
            autoFocus
            rows={6}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              // Enter starts; Shift+Enter adds a new line. Ignore Enter while an IME is composing.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!busy) void start();
              }
            }}
            placeholder={
              group
                ? t("Describe the task for all these projects and press Enter… (Shift+Enter for a new line)")
                : t("Describe the task and press Enter… (Shift+Enter for a new line, or leave empty and just start)")
            }
            className="block w-full resize-none rounded-t-xl bg-transparent px-4 py-3.5 text-copy-14 text-gray-1000 outline-none placeholder:text-gray-700"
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
              <span className="px-1 text-label-13 text-gray-900">{agent ? agent.name : t("No agent installed")}</span>
            )}
            <div className="flex items-center gap-2">
              <Menu>
                <MenuTrigger asChild>
                  <Button size="small" variant="tertiary" disabled={!prompt.trim()} prefix={<Bookmark className="size-3.5" />}>
                    {t("Save prompt")}
                  </Button>
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem icon={<Bookmark />} onSelect={() => savePrompt(false)}>
                    {scope.kind === "project" ? t("Save for this project") : t("Save for this group")}
                  </MenuItem>
                  <MenuItem icon={<Bookmark />} onSelect={() => savePrompt(true)}>
                    {t("Save for all projects")}
                  </MenuItem>
                </MenuContent>
              </Menu>
              <Button variant="primary" loading={busy} disabled={!agent} prefix={<Play className="size-3.5" />} onClick={() => void start()}>
                {t("Start")}
              </Button>
            </div>
          </div>
        </div>

        {agent?.id === "claude-code" && !group && (
          <div className="-mt-3">
            <Tooltip content={t("Claude's list of earlier conversations in this folder, including the ones from VS Code or a terminal")}>
              <button disabled={busy} onClick={() => void pick()} className="flex items-center gap-1.5 rounded-md px-1 py-0.5 text-label-13 text-gray-900 hover:text-gray-1000 disabled:opacity-50">
                <History className="size-3.5" />
                {t("Or continue an earlier conversation")}
              </button>
            </Tooltip>
          </div>
        )}

        {mySaved.length > 0 && (
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-label-13 font-medium text-gray-900">
              <Bookmark className="size-3.5" /> {t("Saved prompts")}
            </div>
            <div className="flex flex-wrap gap-2">
              {mySaved.map((p) => (
                <span key={p.id} className="group flex max-w-full items-center rounded-lg bg-blue-700/10 shadow-[0_0_0_1px_color-mix(in_srgb,var(--ds-blue-700)_35%,transparent)]">
                  <button onClick={() => setPrompt(p.text)} title={p.text} className="max-w-[520px] truncate py-2 pl-3 pr-1 text-left text-label-13 text-gray-1000">
                    {p.text}
                  </button>
                  {p.scope === "all" && <span className="px-1 text-[10px] uppercase tracking-wide text-blue-900">{t("all")}</span>}
                  <button onClick={() => removePrompt(p.id)} aria-label={t("Delete saved prompt")} className="mr-1 rounded p-1 text-gray-800 opacity-0 hover:bg-gray-a200 hover:text-gray-1000 group-hover:opacity-100">
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {!free && <div>
          <div className="mb-2 flex items-center gap-1.5 text-label-12 text-gray-800">
            <Sparkles className="size-3.5" /> {t("Ideas")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(group ? GROUP_IDEAS : PROJECT_IDEAS).map((idea) => (
              <button
                key={idea}
                onClick={() => setPrompt(t(idea))}
                className="rounded-full bg-gray-a100 px-3 py-1.5 text-left text-label-12 text-gray-900 transition-colors hover:bg-gray-a200 hover:text-gray-1000"
              >
                {t(idea)}
              </button>
            ))}
          </div>
        </div>}

        {history.length > 0 && (
          <div>
            <div className="mb-2 text-label-13 font-medium text-gray-900">{t("Earlier sessions")}</div>
            <div className="overflow-hidden rounded-xl bg-bg-100 shadow-border">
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
  running: { label: "Working…", tone: "bg-green-700/15 text-green-900" },
  waiting: { label: "Waiting for you", tone: "bg-amber-700/20 text-amber-900" },
  idle: { label: "Done, your turn", tone: "bg-blue-700/15 text-blue-900" },
  completed: { label: "Finished", tone: "bg-blue-700/15 text-blue-900" },
  stopped: { label: "Stopped", tone: "bg-gray-a200 text-gray-900" },
  error: { label: "Exited with an error", tone: "bg-red-700/15 text-red-900" },
};

function Pane({
  scope,
  session,
  history,
  focused,
  split,
  onFocus,
  onClosePane,
}: {
  scope: Scope;
  session?: Session;
  history: Session[];
  focused: boolean;
  split: boolean;
  onFocus: () => void;
  onClosePane: () => void;
}) {
  const now = useNow(1000);
  const t = useT();
  const st = session ? STATUS_TEXT[session.status] : null;
  const images = useSessionImages(session?.id, !!session && isLive(session));
  const [showImages, setShowImages] = useState(false);
  return (
    <section
      onMouseDownCapture={onFocus}
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg bg-bg-100 shadow-border transition-shadow",
        split && focused && "shadow-[0_0_0_1px_var(--ds-gray-alpha-600)]",
      )}
    >
      {session && (
        <div className={cn("flex h-9 shrink-0 items-center gap-2 border-b border-gray-a300 bg-bg-200 px-3 text-label-13", split && !focused && "opacity-70")}>
          {/* The tab above already names the session; in split view each pane says which one it shows. */}
          {split && (
            <>
              <StatusDot status={session.status} />
              <span className="min-w-0 truncate font-medium text-gray-1000" title={session.initialPrompt ?? session.title}>
                {session.title}
              </span>
            </>
          )}
          <span className={cn("shrink-0 rounded-full px-2 text-label-12 font-medium leading-5", st!.tone)}>{t(st!.label)}</span>
          <span className="tabular shrink-0 text-gray-800">{duration(session.startedAt, session.endedAt, now)}</span>
          <span className="flex-1" />
          {(images.length > 0 || showImages) && (
            <Tooltip content={t("Images the agent made, read or mentioned")}>
              <button
                onClick={() => setShowImages((v) => !v)}
                className={cn(
                  "flex h-6 items-center gap-1.5 rounded-md px-2 text-label-12 transition-colors",
                  showImages ? "bg-blue-700/15 text-blue-900" : "text-gray-900 hover:bg-gray-a200 hover:text-gray-1000",
                )}
              >
                <ImageIcon className="size-3.5" />
                {t("Images")}
                <span className="tabular">{images.length}</span>
              </button>
            </Tooltip>
          )}
          {split && (
            <Tooltip content={t("Close this pane (the session keeps running)")}>
              <IconButton size="tiny" onClick={onClosePane} aria-label={t("Close pane")}>
                <X className="size-3.5" />
              </IconButton>
            </Tooltip>
          )}
        </div>
      )}
      {!session && split && (
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-gray-a300 bg-bg-200 px-3 text-label-13 text-gray-900">
          {t("New agent")}
          <IconButton size="tiny" onClick={onClosePane} aria-label={t("Close pane")}>
            <X className="size-3.5" />
          </IconButton>
        </div>
      )}
      {session ? (
        <>
          <div className="flex min-h-0 flex-1">
            <div className="min-h-0 min-w-0 flex-1 px-1 pt-1">
              <TerminalPane key={session.id} sessionId={session.id} />
            </div>
            {showImages && <ImagesPanel sessionId={session.id} images={images} onClose={() => setShowImages(false)} />}
          </div>
          {isLive(session) ? <Composer sessionId={session.id} /> : <EndedBar session={session} />}
        </>
      ) : (
        <StartPanel scope={scope} history={history} />
      )}
    </section>
  );
}

/** Unsent text per session, kept while you switch between sessions. */
const drafts = new Map<string, string>();

/**
 * A normal text box under the terminal: select all, copy/paste and several
 * lines work as anywhere else. Enter types the text into the agent; Shift+Enter
 * adds a line.
 */
function Composer({ sessionId }: { sessionId: string }) {
  const t = useT();
  const [text, setText] = useState(() => drafts.get(sessionId) ?? "");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    drafts.set(sessionId, text);
  }, [sessionId, text]);
  // Grow with the text, up to about 8 lines.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [text]);
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await api.sendMessage(sessionId, text);
      setText("");
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
      ref.current?.focus();
    }
  };
  return (
    <div className="flex shrink-0 items-end gap-2 border-t border-gray-a300 bg-bg-200 px-2 py-2">
      <textarea
        ref={ref}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          const img = pastedImage(e.nativeEvent);
          if (!img) return;
          e.preventDefault();
          const el = e.currentTarget;
          const [a, b] = [el.selectionStart, el.selectionEnd];
          void img
            .then((path) => setText((t) => `${t.slice(0, a)}${a > 0 && !/\s$/.test(t.slice(0, a)) ? " " : ""}${path} ${t.slice(b)}`))
            .catch(err);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void send();
          }
        }}
        placeholder={t("Write to the agent… (Enter sends, Shift+Enter new line)")}
        className="min-h-8 flex-1 resize-none rounded-md bg-bg-100 px-3 py-1.5 text-copy-14 text-gray-1000 shadow-border outline-none placeholder:text-gray-700 focus:shadow-[0_0_0_1px_var(--ds-gray-alpha-600)]"
      />
      <IconButton onClick={() => void send()} disabled={!text.trim() || busy} aria-label={t("Send")}>
        <Send className="size-4" />
      </IconButton>
    </div>
  );
}

/** Thin bar under the work area: where the agent runs and what else is going on. */
function StatusBar({ scope }: { scope: Scope }) {
  const sessions = useWorkspace((s) => s.sessions);
  const info = useWorkspace((s) => s.info);
  const t = useT();
  const live = sessions.filter(isLive);
  const working = live.filter((s) => s.status === "running").length;
  const waiting = live.filter((s) => s.status === "waiting").length;
  const p = scope.kind === "project" ? scope.project : null;
  const changed = p ? p.git.modified + p.git.untracked : scope.kind === "group" ? scope.members.reduce((n, m) => n + m.git.modified + m.git.untracked, 0) : 0;
  return (
    <div className="flex h-7 shrink-0 items-center gap-4 border-t border-gray-a400 bg-bg-200 px-3 font-mono text-[11px] text-gray-900">
      {p ? (
        <button onClick={() => void api.openFolder({ projectId: p.id }).catch(err)} className="flex min-w-0 items-center gap-1.5 truncate hover:text-gray-1000" title={t("Open folder")}>
          <FolderOpen className="size-3 shrink-0" />
          <span className="truncate">{p.path}</span>
        </button>
      ) : (
        scope.kind === "group" && (
          <span className="flex items-center gap-1.5">
            <Layers className="size-3" />
            {scope.members.length === 1 ? t("1 project") : t("{n} projects", { n: scope.members.length })}
          </span>
        )
      )}
      {p?.git.isRepo && p.git.branch && (
        <span className="flex shrink-0 items-center gap-1">
          <GitBranch className="size-3" />
          {p.git.branch}
          {(p.git.ahead > 0 || p.git.behind > 0) && (
            <span>
              {p.git.ahead > 0 && ` ↑${p.git.ahead}`}
              {p.git.behind > 0 && ` ↓${p.git.behind}`}
            </span>
          )}
        </span>
      )}
      {changed > 0 && <span className="shrink-0 text-amber-900">{t("{n} changed", { n: changed })}</span>}
      <span className="flex-1" />
      {working > 0 && (
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="size-1.5 animate-pulse rounded-full bg-green-700" />
          {t("{n} working", { n: working })}
        </span>
      )}
      {waiting > 0 && (
        <span className="flex shrink-0 items-center gap-1.5 text-amber-900">
          <span className="size-1.5 rounded-full bg-amber-700" />
          {t("{n} waiting for you", { n: waiting })}
        </span>
      )}
      {live.length === 0 && <span className="shrink-0">{t("No agents running")}</span>}
      {info && <span className="shrink-0 text-gray-700">ORBIT {info.version}</span>}
    </div>
  );
}

/** "Open website" menu: local dev servers the agents started, and the project's domain. */
function SiteMenu({ projectId }: { projectId: string }) {
  const [links, setLinks] = useState<{ label: string; url: string }[] | null>(null);
  const t = useT();
  return (
    <Menu onOpenChange={(o) => o && void api.projectLinks(projectId).then(setLinks).catch(() => setLinks([]))}>
      <Tooltip content={t("Open website")}>
        <MenuTrigger asChild>
          <IconButton aria-label={t("Open website")}>
            <Globe className="size-4" />
          </IconButton>
        </MenuTrigger>
      </Tooltip>
      <MenuContent align="end">
        {links === null && <div className="px-3 py-2 text-label-13 text-gray-900">{t("Looking…")}</div>}
        {links?.length === 0 && <div className="max-w-[260px] px-3 py-2 text-label-13 text-gray-900">{t("No address found. Start the dev server from an agent (e.g. “run npm run dev”) and it shows up here.")}</div>}
        {links?.map((l) => (
          <MenuItem key={l.url} icon={<Globe />} onSelect={() => void api.openUrl(l.url).catch(err)}>
            {l.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

/** Icons of a group's projects, overlapping. */
export function GroupIcons({ members, max = 3 }: { members: Project[]; max?: number }) {
  if (members.length === 0) return <Layers className="size-4 shrink-0" />;
  return (
    <span className="flex shrink-0 items-center">
      {members.slice(0, max).map((p, i) => (
        <span key={p.id} className={cn("flex size-[18px] items-center justify-center rounded-[5px] bg-bg-100 shadow-border", i > 0 && "-ml-1.5")}>
          <ProjectIcon project={p} className="size-3" />
        </span>
      ))}
    </span>
  );
}

export function ProjectView({ projectId, groupId, sessionId, fresh }: { projectId?: string; groupId?: string; sessionId?: string; fresh?: boolean }) {
  const project = useWorkspace((s) => (projectId ? s.projects.find((p) => p.id === projectId) : undefined));
  const group = useWorkspace((s) => (groupId ? s.groups.find((g) => g.id === groupId) : undefined));
  const projects = useWorkspace((s) => s.projects);
  const groups = useWorkspace((s) => s.groups);
  const members = useMemo(() => (groupId ? allMembers(projects, groups, groupId) : []), [projects, groups, groupId]);
  const scope: Scope | null = group ? { kind: "group", group, members } : project ? { kind: "project", project } : null;
  const key = groupId ? `group:${groupId}` : (projectId ?? "");

  const sessions = useWorkspace((s) => s.sessions);
  const { stopSession, deleteSession } = useWorkspace.getState();
  const openTerminals = useUI((s) => s.openTerminals);
  const lastTab = useUI((s) => s.lastTab[key]);
  const storedLayout = useUI((s) => s.layouts[key]);
  const route = useUI((s) => s.route);
  const { closeTerminal, setLastTab, setLayout, openDiff, ask, navigate } = useUI.getState();
  const t = useT();
  const isFree = useFreeProjectId() === projectId;
  const [broadcast, setBroadcast] = useState(false);
  const groupsAll = useWorkspace((s) => s.groups);
  const groupLive = useMemo(() => (group ? groupAgents(sessions, groupsAll, group, members) : []), [sessions, groupsAll, group, members]);

  const mine = useMemo(() => (scope ? sessions.filter((s) => inScope(scope, s)) : []), [sessions, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const tabs = useMemo(
    () => mine.filter((s) => isLive(s) || openTerminals.includes(s.id)).sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
    [mine, openTerminals],
  );
  const history = useMemo(() => [...mine].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt)), [mine]);
  const exists = (id: string | null | undefined) => !!id && mine.some((s) => s.id === id);

  // The saved layout (panes pointing at deleted sessions become empty).
  const layout: PaneLayout = useMemo(() => {
    const base = storedLayout ?? { panes: [exists(lastTab) ? lastTab! : (tabs.filter(isLive).at(-1)?.id ?? null)], focus: 0 };
    const panes = base.panes.map((id) => (exists(id) ? id : null));
    return { panes: panes.length ? panes : [null], focus: Math.min(base.focus, Math.max(0, panes.length - 1)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedLayout, lastTab, mine]);
  const split = layout.panes.length > 1;
  const save = (l: PaneLayout) => setLayout(key, l);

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
      setLastTab(key, sessionId);
    } else if (fresh && layout.panes[layout.focus] !== null) {
      const panes = [...layout.panes];
      panes[layout.focus] = null;
      save({ ...layout, panes });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  // Ctrl+Tab / Ctrl+Shift+Tab: next / previous agent tab (also from inside a terminal).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.key !== "Tab" || tabs.length < 2) return;
      e.preventDefault();
      e.stopPropagation();
      const cur = tabs.findIndex((t) => t.id === layout.panes[layout.focus]);
      const next = tabs[(cur + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length];
      useUI.getState().openSession(next.id);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [tabs, layout]);

  if (!scope) return null;

  const focusedId = layout.panes[layout.focus] ?? undefined;
  const focusedSession = mine.find((s) => s.id === focusedId);
  const home = scope.kind === "project" ? { kind: "project" as const, projectId: scope.project.id } : { kind: "group" as const, groupId: scope.group.id };

  const setFocus = (i: number) => {
    if (i === layout.focus) return;
    save({ ...layout, focus: i });
    const id = layout.panes[i];
    if (id) setLastTab(key, id);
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
        title: tr("Stop “{title}”?", { title: s.title }),
        description: tr("Closing a running tab stops the agent (Ctrl+C, then its process tree ends). Files are not touched. You can resume the conversation later."),
        confirmLabel: tr("Stop and close"),
        danger: true,
      });
      if (!ok) return;
      await stopSession(s.id).catch(err);
    }
    closeTerminal(s.id, key);
    if (route.kind === "session" && route.sessionId === s.id) navigate(home);
  };

  const removeHistory = async (s: Session) => {
    const ok = await ask({ title: tr("Delete this session?"), description: tr("Removes it and its saved output from ORBIT. Project files are not touched."), confirmLabel: tr("Delete"), danger: true });
    if (!ok) return;
    try {
      await deleteSession(s.id);
      closeTerminal(s.id, key);
      disposeTerminal(s.id);
      navigate(home);
    } catch (e) {
      err(e);
    }
  };

  const g = scope.kind === "project" ? scope.project.git : null;
  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-200">
      {/* Title bar + tabs */}
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-gray-a400 bg-bg-100 px-3">
        <div className="flex min-w-0 shrink-0 items-center gap-2 pl-1">
          {scope.kind === "project" ? (
            <>
              <ProjectIcon project={scope.project} />
              <span className="max-w-[220px] truncate text-label-14 font-medium">{scope.project.name}</span>
              {g?.isRepo && g.branch && (
                <span className="flex items-center gap-1 font-mono text-[11px] text-gray-900">
                  <GitBranch className="size-3" />
                  {g.branch}
                </span>
              )}
            </>
          ) : (
            <>
              <GroupIcons members={scope.members} />
              {ancestors(groups, scope.group.id)
                .reverse()
                .map((a) => (
                  <button key={a.id} onClick={() => useUI.getState().navigate({ kind: "group", groupId: a.id })} className="flex shrink-0 items-center gap-1 text-label-14 text-gray-900 hover:text-gray-1000">
                    <span className="max-w-[140px] truncate">{a.name}</span>
                    <ChevronRight className="size-3.5 text-gray-700" />
                  </button>
                ))}
              <span className="max-w-[220px] truncate text-label-14 font-medium">{scope.group.name}</span>
              <span className="rounded-full bg-gray-a200 px-2 py-0.5 text-label-12 text-gray-900">
                {scope.members.length === 1 ? t("1 project") : t("{n} projects", { n: scope.members.length })}
              </span>
            </>
          )}
        </div>
        <div className="h-5 w-px shrink-0 bg-gray-a400" />
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map((s) => (
            <Tab key={s.id} session={s} active={s.id === focusedId} visible={layout.panes.includes(s.id)} onClose={() => void closeTab(s)} />
          ))}
          {focusedSession && !tabs.some((t) => t.id === focusedSession.id) && <Tab session={focusedSession} active onClose={() => void closeTab(focusedSession)} />}
          <Tooltip content={t("New agent")} shortcut="Ctrl N">
            <IconButton size="tiny" className="shrink-0" onClick={() => navigate(freshRoute(scope))} aria-label={t("New agent")}>
              <Plus className="size-4" />
            </IconButton>
          </Tooltip>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Tooltip content={split ? t("Back to one pane") : t("Split: two sessions side by side")}>
            <IconButton active={split} onClick={toggleSplit} aria-label={t("Toggle split view")}>
              <Columns2 className="size-4" />
            </IconButton>
          </Tooltip>
          {focusedSession && g?.isRepo && (
            <Button size="small" variant="tertiary" prefix={<FileDiff className="size-4" />} onClick={() => openDiff(focusedSession.id)}>
              {t("Changes")}
            </Button>
          )}
          {scope.kind === "project" && (
            <>
              <Tooltip content={t("Open in VS Code")}>
                <IconButton onClick={() => void api.openInEditor(scope.project.id).catch(err)} aria-label={t("Open in VS Code")}>
                  <Code2 className="size-4" />
                </IconButton>
              </Tooltip>
              {!isFree && <SiteMenu projectId={scope.project.id} />}
            </>
          )}
          {scope.kind === "project" ? (
            <Tooltip content={t("Open folder")}>
              <IconButton onClick={() => void api.openFolder({ projectId: scope.project.id }).catch(err)} aria-label={t("Open folder")}>
                <FolderOpen className="size-4" />
              </IconButton>
            </Tooltip>
          ) : (
            <>
            {groupLive.length > 0 && (
              <Button variant="secondary" size="small" prefix={<Send className="size-3.5" />} onClick={() => setBroadcast(true)}>
                {t("Message all ({n})", { n: groupLive.length })}
              </Button>
            )}
            <BroadcastDialog open={broadcast} onClose={() => setBroadcast(false)} group={scope.group} members={scope.members} />
            <Tooltip content={t("Edit group")}>
              <IconButton onClick={() => useUI.getState().openGroupDialog({ groupId: scope.group.id })} aria-label={t("Edit group")}>
                <Pencil className="size-4" />
              </IconButton>
            </Tooltip>
            </>
          )}
          {(focusedSession || scope.kind === "project") && (
            <Menu>
              <Tooltip content={t("More options")}>
                <MenuTrigger asChild>
                  <IconButton aria-label={t("More options")}>
                    <Settings2 className="size-4" />
                  </IconButton>
                </MenuTrigger>
              </Tooltip>
              <MenuContent align="end">
                {scope.kind === "project" && (
                  <>
                    {!isFree && <MenuItem icon={<Pencil />} onSelect={() => useUI.setState({ renameProjectId: scope.project.id })}>
                      {t("Rename project…")}
                    </MenuItem>}
                    <MenuItem icon={<Plus />} onSelect={() => useUI.getState().openNewSession({ projectId: scope.project.id })}>
                      {t("New session with options…")}
                    </MenuItem>
                  </>
                )}
                {focusedSession && (
                  <>
                    {scope.kind === "project" && <MenuSeparator />}
                    {isLive(focusedSession) ? (
                      <MenuItem icon={<Square />} danger onSelect={() => void closeTab(focusedSession)}>
                        {t("Stop session")}
                      </MenuItem>
                    ) : (
                      <MenuItem icon={<Trash2 />} danger onSelect={() => void removeHistory(focusedSession)}>
                        {t("Delete session")}
                      </MenuItem>
                    )}
                  </>
                )}
              </MenuContent>
            </Menu>
          )}
        </div>
      </div>

      {/* Panes */}
      <div className="flex min-h-0 flex-1 gap-2 p-2">
        {layout.panes.map((id, i) => (
          <Pane
            key={i}
            scope={scope}
            session={mine.find((s) => s.id === id)}
            history={history}
            focused={i === layout.focus}
            split={split}
            onFocus={() => setFocus(i)}
            onClosePane={() => closePane(i)}
          />
        ))}
      </div>

      <StatusBar scope={scope} />
    </div>
  );
}
