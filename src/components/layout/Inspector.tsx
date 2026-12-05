import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Copy, FileDiff, GitBranch, MousePointerClick, Square, Terminal, X, FolderTree, RefreshCw, Play } from "lucide-react";
import { toast } from "sonner";
import { useUI } from "@/store/ui";
import { isLive, useWorkspace } from "@/store/workspace";
import { useNow } from "@/lib/useNow";
import { clockTime, duration, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { api } from "@/services/backend";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { StatusBadge } from "@/components/ui/status";
import { Button, IconButton, Spinner } from "@/components/ui/button";
import { Badge, EmptyState, Segmented } from "@/components/ui/primitives";
import { Tooltip } from "@/components/ui/overlays";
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
  "?": { label: "U", cls: "text-green-900" },
};

export const EVENT_DOT: Record<SessionEventType, string> = {
  "session.started": "bg-green-700",
  "session.completed": "bg-gray-1000",
  "session.waiting": "bg-amber-700",
  "session.error": "bg-red-700",
  "session.stopped": "bg-gray-600",
  "files.modified": "bg-blue-700",
  "git.branch_created": "bg-purple-700",
  "git.worktree_created": "bg-teal-700",
};

function useChanges(sessionId: string | undefined, refreshKey: string) {
  const [files, setFiles] = useState<ChangedFile[] | null>(null);
  const load = useCallback(async () => {
    if (!sessionId) return;
    try {
      setFiles(await api.changes(sessionId));
    } catch {
      setFiles([]);
    }
  }, [sessionId]);
  useEffect(() => {
    setFiles(null);
    void load();
  }, [load, refreshKey]);
  return { files, reload: load };
}

export function Inspector() {
  const open = useUI((s) => s.inspectorOpen);
  const toggle = useUI((s) => s.toggleInspector);
  const selectedId = useUI((s) => s.selectedSessionId);
  const { openSession, openDiff, ask } = useUI();
  const { sessions, agents, projects, events, stopSession, resumeSession } = useWorkspace();
  const now = useNow(1000);
  const [tab, setTab] = useState<"overview" | "changes" | "history">("overview");

  const session = sessions.find((s) => s.id === selectedId);
  const agent = agents.find((a) => a.id === session?.agentId);
  const project = projects.find((p) => p.id === session?.projectId);
  const history = useMemo(
    () => events.filter((e) => e.sessionId === selectedId).sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    [events, selectedId],
  );
  // Refetch changes whenever a files.modified event lands for this session.
  const fileEvents = history.filter((e) => e.type === "files.modified").length;
  const { files, reload } = useChanges(session?.id, `${session?.id}:${fileEvents}:${session?.status}`);

  if (!open) return null;
  const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));
  const live = session ? isLive(session) : false;
  const adds = (files ?? []).reduce((n, f) => n + f.additions, 0);
  const dels = (files ?? []).reduce((n, f) => n + f.deletions, 0);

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
          description="Select a session to inspect its agent, process, Git changes and history. Double-click opens its terminal."
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 border-b border-gray-a400 p-4">
            <div className="flex items-start gap-3">
              {agent && <AgentIcon provider={agent.provider} size={32} />}
              <div className="min-w-0 flex-1">
                <div className="text-heading-16 leading-5">{session.title}</div>
                <div className="mt-1 truncate font-mono text-[11px] text-gray-800">{session.id}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={session.status} />
              <span className="tabular text-label-12 text-gray-900">
                {duration(session.startedAt, session.endedAt, now)} · active {relativeTime(session.lastActivityAt, now)}
              </span>
            </div>
            {session.status === "waiting" && (
              <p className="rounded-md bg-amber-100 px-3 py-2 text-copy-13 text-amber-900 shadow-[0_0_0_1px_var(--ds-amber-400)]">
                The agent has gone quiet — it is most likely waiting for your input. Open the terminal to respond.
              </p>
            )}
            {session.status === "error" && (
              <p className="rounded-md bg-red-100 px-3 py-2 text-copy-13 text-red-900 shadow-[0_0_0_1px_var(--ds-red-400)]">
                The process exited with code {session.exitCode ?? "unknown"}. Check the terminal output for details.
              </p>
            )}
            <div className="flex gap-2">
              <Button size="small" variant="primary" prefix={<Terminal className="size-4" />} className="flex-1" onClick={() => openSession(session.id)}>
                Open terminal
              </Button>
              {live ? (
                <Tooltip content="Stop session">
                  <IconButton
                    variant="secondary"
                    onClick={async () => {
                      if (await ask({ title: "Stop this session?", description: "ORBIT sends Ctrl+C, then ends the agent's process tree. Files are not touched.", confirmLabel: "Stop session", danger: true }))
                        void stopSession(session.id).catch(err);
                    }}
                    aria-label="Stop session"
                  >
                    <Square className="size-3.5 text-red-900" />
                  </IconButton>
                </Tooltip>
              ) : (
                <Tooltip content={session.resumable ? "Resume this conversation" : "Relaunch agent here"}>
                  <IconButton
                    variant="secondary"
                    onClick={() =>
                      void resumeSession(session.id, session.resumable ? "resume" : "new")
                        .then(() => openSession(session.id))
                        .catch(err)
                    }
                    aria-label="Relaunch"
                  >
                    <Play className="size-3.5" />
                  </IconButton>
                </Tooltip>
              )}
            </div>
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "overview", label: "Overview" },
                { value: "changes", label: <>Changes <span className="tabular text-gray-800">{files?.length ?? "…"}</span></> },
                { value: "history", label: <>History <span className="tabular text-gray-800">{history.length}</span></> },
              ]}
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "overview" && (
              <>
                <Block title="Session">
                  <Row label="Project">{project?.name ?? "—"}</Row>
                  <Row label="Directory" mono>{session.workingDirectory}</Row>
                  {session.initialPrompt && <Row label="Prompt">{session.initialPrompt}</Row>}
                  <Row label="Started">{new Date(session.startedAt).toLocaleString()}</Row>
                  {session.endedAt && <Row label="Ended">{new Date(session.endedAt).toLocaleString()}</Row>}
                </Block>
                <Block title="Agent">
                  <Row label="Agent">
                    {agent?.name ?? session.agentId} {agent?.version && <span className="font-mono text-[11px] text-gray-800">v{agent.version}</span>}
                  </Row>
                  <Row label="Model" mono>{session.model ?? <span className="font-sans text-gray-700">Agent default</span>}</Row>
                  <Row label="Resume">
                    {session.resumable ? (
                      <Badge tone="green">Exact conversation</Badge>
                    ) : agent?.capabilities.continueLast ? (
                      <Badge tone="amber">Continue latest in folder</Badge>
                    ) : (
                      <Badge>Not supported</Badge>
                    )}
                  </Row>
                  {session.agentSessionId && <Row label="Conv. id" mono>{session.agentSessionId}</Row>}
                </Block>
                <Block title="Process">
                  <Row label="State">{live ? "Attached to ORBIT" : "Not running"}</Row>
                  <Row label="PID" mono>{session.processId ?? "—"}</Row>
                  {session.exitCode !== null && <Row label="Exit code" mono>{session.exitCode}</Row>}
                </Block>
                <Block
                  title="Git"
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
                  <Row label="Branch" mono>
                    {session.gitBranch ? (
                      <span className="inline-flex items-center gap-1"><GitBranch className="size-3 text-gray-700" />{session.gitBranch}</span>
                    ) : "—"}
                  </Row>
                  {session.baseBranch && <Row label="Based on" mono>{session.baseBranch}</Row>}
                  <Row label="Worktree" mono>
                    {session.worktreePath ? (
                      <span className="inline-flex items-start gap-1"><FolderTree className="mt-0.5 size-3 shrink-0 text-gray-700" />{session.worktreePath}</span>
                    ) : <span className="font-sans text-gray-800">Shared checkout</span>}
                  </Row>
                  <Row label="Changes">
                    {files === null ? <Spinner /> : (
                      <span className="font-mono text-[12px]">
                        {files.length} files <span className="text-green-900">+{adds}</span> <span className="text-red-900">−{dels}</span>
                      </span>
                    )}
                  </Row>
                </Block>
              </>
            )}

            {tab === "changes" && (
              <Block
                title={files ? `${files.length} changed files` : "Changed files"}
                action={<button onClick={() => void reload()} className="text-gray-800 hover:text-gray-1000" aria-label="Refresh"><RefreshCw className="size-3.5" /></button>}
              >
                {files === null ? (
                  <div className="flex justify-center py-6"><Spinner /></div>
                ) : files.length === 0 ? (
                  <div className="py-6 text-center text-label-13 text-gray-800">No changes in this session's working tree.</div>
                ) : (
                  <ul className="-mx-2 flex flex-col">
                    {files.map((f) => (
                      <li key={f.path}>
                        <button onClick={() => openDiff(session.id)} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-gray-a100">
                          <span className={cn("w-3 font-mono text-[11px] font-semibold", FILE_STATUS[f.status]?.cls)}>{FILE_STATUS[f.status]?.label}</span>
                          <span className="min-w-0 flex-1 truncate font-mono text-[12px]" title={f.path}>{f.path}</span>
                          <span className="tabular font-mono text-[11px] text-green-900">+{f.additions}</span>
                          <span className="tabular font-mono text-[11px] text-red-900">−{f.deletions}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <Button size="small" variant="secondary" className="mt-3 w-full" prefix={<FileDiff className="size-4" />} onClick={() => openDiff(session.id)}>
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
                        <span className={cn("absolute -left-[21px] top-1.5 size-2 rounded-full ring-4 ring-bg-100", EVENT_DOT[e.type] ?? "bg-gray-600")} />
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
