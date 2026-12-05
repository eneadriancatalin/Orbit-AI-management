import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Copy, FileDiff, GitBranch, MessageSquare, MousePointerClick, Square, Terminal, X, FolderTree } from "lucide-react";
import { toast } from "sonner";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { useNow } from "@/lib/useNow";
import { clockTime, duration, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { StatusBadge } from "@/components/ui/status";
import { Button, IconButton } from "@/components/ui/button";
import { Badge, EmptyState, Segmented } from "@/components/ui/primitives";
import { Tooltip } from "@/components/ui/overlays";
import { ContextUsage } from "@/features/sessions/SessionCard";
import { loadTranscript } from "@/services/backend";
import { ansiToReact } from "@/lib/ansi";
import type { ChangedFile, SessionEventType } from "@/types/domain";

function Row({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[96px_1fr] items-baseline gap-3 py-1.5">
      <span className="text-label-12 text-gray-900">{label}</span>
      <span className={cn("selectable min-w-0 break-words text-label-13 text-gray-1000", mono && "font-mono text-[12px]")}>{children}</span>
    </div>
  );
}

function Block({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-gray-a400 px-4 py-3 last:border-b-0">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-label-12 font-medium uppercase tracking-wide text-gray-800">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const FILE_STATUS: Record<ChangedFile["status"], { label: string; cls: string }> = {
  M: { label: "M", cls: "text-amber-900" },
  A: { label: "A", cls: "text-green-900" },
  D: { label: "D", cls: "text-red-900" },
  R: { label: "R", cls: "text-blue-900" },
  "?": { label: "U", cls: "text-gray-900" },
};

const EVENT_DOT: Record<SessionEventType, string> = {
  "session.started": "bg-green-700",
  "session.completed": "bg-gray-1000",
  "session.waiting": "bg-amber-700",
  "session.error": "bg-red-700",
  "session.stopped": "bg-gray-600",
  "files.modified": "bg-blue-700",
  "git.branch_created": "bg-purple-700",
  "git.worktree_created": "bg-teal-700",
};

function TerminalPreview({ sessionId }: { sessionId: string }) {
  const [lines, setLines] = useState<string[] | null>(null);
  useEffect(() => {
    let alive = true;
    setLines(null);
    void loadTranscript(sessionId).then((l) => alive && setLines(l));
    return () => {
      alive = false;
    };
  }, [sessionId]);
  if (lines === null) return <div className="h-24 animate-pulse rounded-md bg-gray-a100" />;
  if (lines.length === 0) return <div className="rounded-md bg-bg-200 p-3 text-label-12 text-gray-800 shadow-border">No output captured.</div>;
  return (
    <div className="selectable max-h-52 overflow-auto rounded-md bg-black p-3 font-mono text-[11.5px] leading-[18px] text-[#ededed] shadow-border">
      {lines.map((l, i) => (
        <div key={i} className="whitespace-pre-wrap">{ansiToReact(l) || " "}</div>
      ))}
    </div>
  );
}

export function Inspector() {
  const open = useUI((s) => s.inspectorOpen);
  const toggle = useUI((s) => s.toggleInspector);
  const selectedId = useUI((s) => s.selectedSessionId);
  const { sessions, agents, projects, events } = useWorkspace();
  const now = useNow(1000);
  const [tab, setTab] = useState<"overview" | "changes" | "history">("overview");

  const session = sessions.find((s) => s.id === selectedId);
  const agent = agents.find((a) => a.id === session?.agentId);
  const project = projects.find((p) => p.id === session?.projectId);
  const history = useMemo(
    () => events.filter((e) => e.sessionId === selectedId).sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    [events, selectedId],
  );

  if (!open) return null;

  const pending = (what: string) => toast(`${what} arrives in Phase 4`, { description: "Requires the backend process manager." });
  const live = session && (session.status === "running" || session.status === "waiting");

  return (
    <aside className="flex h-full w-[340px] shrink-0 animate-fade-in flex-col border-l border-gray-a400 bg-bg-100 xl:w-[380px]">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-gray-a400 px-4">
        <span className="text-label-14 font-medium">Inspector</span>
        <IconButton size="tiny" onClick={() => toggle(false)} aria-label="Close inspector">
          <X className="size-4" />
        </IconButton>
      </div>

      {!session ? (
        <EmptyState
          className="flex-1"
          icon={<MousePointerClick className="size-5" />}
          title="No session selected"
          description="Select a session to inspect its agent, process, Git changes and history."
        />
      ) : (
        <>
          {/* Header */}
          <div className="flex flex-col gap-3 border-b border-gray-a400 p-4">
            <div className="flex items-start gap-3">
              {agent && <AgentIcon provider={agent.provider} size={32} />}
              <div className="min-w-0 flex-1">
                <div className="text-heading-16 leading-5">{session.title}</div>
                <div className="mt-1 font-mono text-[11px] text-gray-800">{session.id}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={session.status} />
              <span className="tabular text-label-12 text-gray-900">
                {duration(session.startedAt, session.endedAt, now)} · active {relativeTime(session.lastActivityAt, now)}
              </span>
            </div>
            {session.currentTask && (
              <p
                className={cn(
                  "selectable rounded-md px-3 py-2 text-copy-13",
                  session.status === "waiting"
                    ? "bg-amber-100 text-amber-900 shadow-[0_0_0_1px_var(--ds-amber-400)]"
                    : session.status === "error"
                      ? "bg-red-100 text-red-900 shadow-[0_0_0_1px_var(--ds-red-400)]"
                      : "bg-bg-200 text-gray-1000 shadow-border",
                )}
              >
                {session.currentTask}
              </p>
            )}
            <div className="flex gap-2">
              <Button size="small" variant="secondary" prefix={<Terminal className="size-4" />} className="flex-1" onClick={() => pending("The live terminal")}>
                Terminal
              </Button>
              <Button size="small" variant="secondary" prefix={<MessageSquare className="size-4" />} className="flex-1" disabled={!live} onClick={() => pending("Sending input")}>
                Reply
              </Button>
              <Tooltip content="Stop session">
                <IconButton variant="secondary" disabled={!live} onClick={() => pending("Stopping sessions")} aria-label="Stop session">
                  <Square className="size-3.5 text-red-900" />
                </IconButton>
              </Tooltip>
            </div>
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "overview", label: "Overview" },
                { value: "changes", label: <>Changes <span className="tabular text-gray-800">{session.changedFiles.length}</span></> },
                { value: "history", label: "History" },
              ]}
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "overview" && (
              <>
                <Block title="Session">
                  <Row label="Project">{project?.name}</Row>
                  <Row label="Directory" mono>{session.workingDirectory}</Row>
                  <Row label="Started">{new Date(session.startedAt).toLocaleString()}</Row>
                  {session.endedAt && <Row label="Ended">{new Date(session.endedAt).toLocaleString()}</Row>}
                </Block>
                <Block title="Agent">
                  <Row label="Agent">{agent?.name} {agent?.version && <span className="font-mono text-[11px] text-gray-800">v{agent.version}</span>}</Row>
                  <Row label="Model" mono>{session.model ?? <span className="text-gray-700">Not reported</span>}</Row>
                  <Row label="Context"><ContextUsage value={session.contextUsage} /></Row>
                  <Row label="Resume">
                    {agent?.capabilities.resume ? <Badge tone="green">Supported</Badge> : <Badge>Not supported</Badge>}
                  </Row>
                </Block>
                <Block title="Process">
                  <Row label="State">{live ? "Attached" : "Not running"}</Row>
                  <Row label="PID" mono>{session.processId ?? "—"}</Row>
                </Block>
                <Block title="Git">
                  <Row label="Branch" mono>
                    {session.gitBranch ? (
                      <span className="inline-flex items-center gap-1"><GitBranch className="size-3 text-gray-700" />{session.gitBranch}</span>
                    ) : "—"}
                  </Row>
                  <Row label="Worktree" mono>
                    {session.worktreePath ? (
                      <span className="inline-flex items-start gap-1"><FolderTree className="mt-0.5 size-3 shrink-0 text-gray-700" />{session.worktreePath}</span>
                    ) : <span className="font-sans text-gray-800">Shared checkout</span>}
                  </Row>
                </Block>
                <Block
                  title="Output"
                  action={
                    <button
                      onClick={() => {
                        void navigator.clipboard.writeText(session.workingDirectory);
                        toast.success("Path copied");
                      }}
                      className="text-gray-800 hover:text-gray-1000"
                      aria-label="Copy working directory"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  }
                >
                  <TerminalPreview sessionId={session.id} />
                </Block>
              </>
            )}

            {tab === "changes" && (
              <Block title={`${session.changedFiles.length} changed files`}>
                {session.changedFiles.length === 0 ? (
                  <div className="py-6 text-center text-label-13 text-gray-800">No file changes in this session.</div>
                ) : (
                  <ul className="-mx-2 flex flex-col">
                    {session.changedFiles.map((f) => (
                      <li key={f.path}>
                        <button
                          onClick={() => pending("The diff viewer")}
                          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-gray-a100"
                        >
                          <span className={cn("w-3 font-mono text-[11px] font-semibold", FILE_STATUS[f.status].cls)}>{FILE_STATUS[f.status].label}</span>
                          <span className="min-w-0 flex-1 truncate font-mono text-[12px]" title={f.path}>{f.path}</span>
                          <span className="tabular font-mono text-[11px] text-green-900">+{f.additions}</span>
                          <span className="tabular font-mono text-[11px] text-red-900">−{f.deletions}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <Button size="small" variant="secondary" className="mt-3 w-full" prefix={<FileDiff className="size-4" />} onClick={() => pending("The diff viewer")}>
                  Review diff
                </Button>
              </Block>
            )}

            {tab === "history" && (
              <Block title="Events">
                {history.length === 0 ? (
                  <div className="py-6 text-center text-label-13 text-gray-800">No events recorded.</div>
                ) : (
                  <ol className="relative ml-1 flex flex-col gap-3 border-l border-gray-a400 py-1 pl-4">
                    {history.map((e) => (
                      <li key={e.id} className="relative">
                        <span className={cn("absolute -left-[21px] top-1.5 size-2 rounded-full ring-4 ring-bg-100", EVENT_DOT[e.type])} />
                        <div className="text-label-13">{e.content}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-gray-800">
                          {clockTime(e.timestamp)} · {e.type}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </Block>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
