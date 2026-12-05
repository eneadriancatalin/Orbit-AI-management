import type { ReactNode } from "react";
import { GitBranch, Clock, FileDiff, Cpu, Square, Terminal, Copy, FolderTree, FolderOpen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Agent, Project, Session } from "@/types/domain";
import { cn } from "@/lib/cn";
import { duration, relativeTime } from "@/lib/format";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { StatusBadge, StatusDot, STATUS } from "@/components/ui/status";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/overlays";
import { useUI } from "@/store/ui";
import { isLive, useWorkspace } from "@/store/workspace";
import { api } from "@/services/backend";

export interface SessionViewProps {
  session: Session;
  agent?: Agent;
  project?: Project;
  selected: boolean;
  now: number;
  onSelect: () => void;
}

function taskLine(s: Session): { text: string; tone: string } {
  if (s.status === "waiting") return { text: "Waiting for your input", tone: "text-amber-900" };
  if (s.status === "error") return { text: `Exited with code ${s.exitCode ?? "?"}`, tone: "text-red-900" };
  if (s.status === "stopped") return { text: s.initialPrompt ?? "Stopped", tone: "text-gray-900" };
  return { text: s.initialPrompt ?? (s.status === "running" ? "Interactive session" : "No prompt recorded"), tone: "text-gray-900" };
}

/** Context menu shared by card and row. */
export function SessionContextMenu({ session, children }: { session: Session; children: ReactNode }) {
  const live = isLive(session);
  const { openSession, openDiff, ask } = useUI.getState();
  const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem icon={<Terminal />} onSelect={() => openSession(session.id)}>Open terminal</ContextMenuItem>
        <ContextMenuItem icon={<FileDiff />} onSelect={() => openDiff(session.id)}>View changes</ContextMenuItem>
        <ContextMenuItem icon={<FolderOpen />} onSelect={() => void api.openFolder({ sessionId: session.id }).catch(err)}>Open folder</ContextMenuItem>
        <ContextMenuItem
          icon={<Copy />}
          onSelect={() => {
            void navigator.clipboard.writeText(session.workingDirectory);
            toast.success("Path copied");
          }}
        >
          Copy working directory
        </ContextMenuItem>
        <ContextMenuSeparator />
        {live ? (
          <ContextMenuItem
            icon={<Square />}
            danger
            onSelect={async () => {
              if (await ask({ title: "Stop this session?", description: "ORBIT sends Ctrl+C, then ends the agent's process tree. Files are not touched.", confirmLabel: "Stop session", danger: true }))
                void useWorkspace.getState().stopSession(session.id).catch(err);
            }}
          >
            Stop session
          </ContextMenuItem>
        ) : (
          <ContextMenuItem
            icon={<Trash2 />}
            danger
            onSelect={async () => {
              if (await ask({ title: "Delete session history?", description: "Removes this session's events and saved output from ORBIT. Files, branches and worktrees are not touched.", confirmLabel: "Delete history", danger: true }))
                void useWorkspace.getState().deleteSession(session.id).catch(err);
            }}
          >
            Delete history
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function SessionCard({ session, agent, project, selected, now, onSelect }: SessionViewProps) {
  const task = taskLine(session);
  const openSession = useUI((s) => s.openSession);
  return (
    <SessionContextMenu session={session}>
      <button
        onClick={onSelect}
        onDoubleClick={() => openSession(session.id)}
        className={cn(
          "group relative flex w-full flex-col gap-3 rounded-lg bg-bg-100 p-3.5 text-left shadow-border transition-shadow",
          selected ? "shadow-[0_0_0_1px_var(--ds-gray-1000)]" : "hover:shadow-[0_0_0_1px_var(--ds-gray-alpha-500),var(--ds-shadow-small)]",
        )}
      >
        {session.status === "waiting" && <span className="absolute inset-y-3 left-0 w-0.5 rounded-r bg-amber-700" />}
        {session.status === "error" && <span className="absolute inset-y-3 left-0 w-0.5 rounded-r bg-red-700" />}

        <div className="flex items-start gap-2.5">
          {agent && <AgentIcon provider={agent.provider} size={28} />}
          <div className="min-w-0 flex-1">
            <div className="truncate text-heading-14">{session.title}</div>
            <div className="mt-0.5 flex items-center gap-1 truncate text-label-12 text-gray-900">
              <span className="truncate">{project?.name ?? "—"}</span>
              <span className="text-gray-600">·</span>
              <span className="truncate">{agent?.name ?? session.agentId}</span>
            </div>
          </div>
          <StatusBadge status={session.status} />
        </div>

        <div className={cn("line-clamp-2 min-h-9 text-copy-13", task.tone)}>{task.text}</div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[11px] text-gray-900">
          {session.gitBranch && (
            <span className="flex min-w-0 max-w-full items-center gap-1">
              {session.worktreePath ? <FolderTree className="size-3 shrink-0 text-gray-700" /> : <GitBranch className="size-3 shrink-0 text-gray-700" />}
              <span className="truncate">{session.gitBranch}</span>
            </span>
          )}
          {session.model && (
            <span className="flex items-center gap-1">
              <Cpu className="size-3 text-gray-700" />
              {session.model}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-gray-a300 pt-2.5 text-label-12 text-gray-900">
          <span className="tabular flex items-center gap-1" title="Duration">
            <Clock className="size-3 text-gray-700" />
            {duration(session.startedAt, session.endedAt, now)}
          </span>
          <span className="flex items-center gap-2">
            <span
              role="button"
              onClick={(e) => {
                e.stopPropagation();
                openSession(session.id);
              }}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-gray-900 opacity-0 transition-opacity hover:bg-gray-a200 hover:text-gray-1000 group-hover:opacity-100"
            >
              <Terminal className="size-3" /> Open
            </span>
            <span className="tabular text-gray-800">{relativeTime(session.lastActivityAt, now)}</span>
          </span>
        </div>
      </button>
    </SessionContextMenu>
  );
}

export const LIST_HEADER = ["Session", "Project", "Branch", "Status", "Duration", "Model", "Activity"];
/** 6 columns when narrow, 7 (with Model) from a 56rem container up. */
export const LIST_GRID =
  "grid-cols-[minmax(180px,2.2fr)_minmax(90px,1fr)_minmax(110px,1.2fr)_96px_80px_72px] @4xl:grid-cols-[minmax(200px,2.2fr)_minmax(110px,1fr)_minmax(130px,1.2fr)_104px_84px_120px_80px]";

export function SessionRow({ session, agent, project, selected, now, onSelect }: SessionViewProps) {
  const openSession = useUI((s) => s.openSession);
  return (
    <SessionContextMenu session={session}>
      <button
        onClick={onSelect}
        onDoubleClick={() => openSession(session.id)}
        className={cn(
          `grid h-11 w-full ${LIST_GRID} items-center gap-4 border-b border-gray-a300 px-4 text-left text-label-13 transition-colors last:border-b-0`,
          selected ? "bg-gray-a200" : "hover:bg-gray-a100",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <StatusDot status={session.status} />
          {agent && <AgentIcon provider={agent.provider} size={18} />}
          <span className="truncate font-medium text-gray-1000">{session.title}</span>
        </span>
        <span className="truncate text-gray-900">{project?.name}</span>
        <span className="flex min-w-0 items-center gap-1 font-mono text-[11px] text-gray-900">
          {session.gitBranch ? (
            <>
              <GitBranch className="size-3 shrink-0 text-gray-700" />
              <span className="truncate">{session.gitBranch}</span>
            </>
          ) : (
            <span className="text-gray-700">—</span>
          )}
        </span>
        <span className={cn("truncate", STATUS[session.status].text)}>{STATUS[session.status].label}</span>
        <span className="tabular text-gray-900">{duration(session.startedAt, session.endedAt, now)}</span>
        <span className="hidden truncate font-mono text-[11px] text-gray-900 @4xl:block">{session.model ?? "—"}</span>
        <span className="tabular text-right text-gray-800">{relativeTime(session.lastActivityAt, now)}</span>
      </button>
    </SessionContextMenu>
  );
}
