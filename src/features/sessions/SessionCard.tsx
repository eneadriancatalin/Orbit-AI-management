import { GitBranch, Clock, FileDiff, Cpu, Square, Terminal, Copy, MessageSquare } from "lucide-react";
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
import { toast } from "sonner";
import type { ReactNode } from "react";

export interface SessionViewProps {
  session: Session;
  agent?: Agent;
  project?: Project;
  selected: boolean;
  now: number;
  onSelect: () => void;
}

export function ContextUsage({ value, className }: { value: number | null; className?: string }) {
  if (value == null) return <span className={cn("text-gray-700", className)}>—</span>;
  const pct = Math.round(value * 100);
  const color = value > 0.85 ? "bg-red-700" : value > 0.65 ? "bg-amber-700" : "bg-gray-1000";
  return (
    <span className={cn("flex items-center gap-1.5", className)} title={`${pct}% of context window used`}>
      <span className="h-1 w-10 overflow-hidden rounded-full bg-gray-a300">
        <span className={cn("block h-full rounded-full", color)} style={{ width: `${pct}%` }} />
      </span>
      <span className="tabular font-mono text-[11px] text-gray-900">{pct}%</span>
    </span>
  );
}

/** Context menu shared by card and row. Actions not yet wired say so. */
export function SessionContextMenu({ session, children }: { session: Session; children: ReactNode }) {
  const live = session.status === "running" || session.status === "waiting";
  const pending = (what: string) => toast(`${what} arrives in Phase 4`, { description: "Requires the backend process manager." });
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem icon={<Terminal />} onSelect={() => pending("Opening the live terminal")}>Open terminal</ContextMenuItem>
        <ContextMenuItem icon={<MessageSquare />} disabled={!live} onSelect={() => pending("Sending input")}>Send message…</ContextMenuItem>
        <ContextMenuItem icon={<FileDiff />} onSelect={() => pending("The diff viewer")}>View changes</ContextMenuItem>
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
        <ContextMenuItem icon={<Square />} danger disabled={!live} onSelect={() => pending("Stopping sessions")}>Stop session</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function SessionCard({ session, agent, project, selected, now, onSelect }: SessionViewProps) {
  const adds = session.changedFiles.reduce((n, f) => n + f.additions, 0);
  const dels = session.changedFiles.reduce((n, f) => n + f.deletions, 0);
  return (
    <SessionContextMenu session={session}>
      <button
        onClick={onSelect}
        className={cn(
          "group relative flex w-full flex-col gap-3 rounded-lg bg-bg-100 p-3.5 text-left shadow-border transition-shadow",
          selected
            ? "shadow-[0_0_0_1px_var(--ds-gray-1000)]"
            : "hover:shadow-[0_0_0_1px_var(--ds-gray-alpha-500),var(--ds-shadow-small)]",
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
              <span className="truncate">{agent?.name}</span>
            </div>
          </div>
          <StatusBadge status={session.status} />
        </div>

        <div
          className={cn(
            "line-clamp-2 min-h-9 text-copy-13",
            session.status === "waiting" ? "text-amber-900" : session.status === "error" ? "text-red-900" : "text-gray-900",
          )}
        >
          {session.currentTask ?? <span className="text-gray-700">No active task</span>}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[11px] text-gray-900">
          {session.gitBranch && (
            <span className="flex min-w-0 max-w-full items-center gap-1">
              <GitBranch className="size-3 shrink-0 text-gray-700" />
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
          <div className="flex items-center gap-3">
            <span className="tabular flex items-center gap-1" title="Running duration">
              <Clock className="size-3 text-gray-700" />
              {duration(session.startedAt, session.endedAt, now)}
            </span>
            {session.changedFiles.length > 0 && (
              <span className="tabular flex items-center gap-1 font-mono text-[11px]" title={`${session.changedFiles.length} changed files`}>
                <span className="text-green-900">+{adds}</span>
                <span className="text-red-900">−{dels}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <ContextUsage value={session.contextUsage} />
            <span className="tabular text-gray-800">{relativeTime(session.lastActivityAt, now)}</span>
          </div>
        </div>
      </button>
    </SessionContextMenu>
  );
}

export function SessionRow({ session, agent, project, selected, now, onSelect }: SessionViewProps) {
  return (
    <SessionContextMenu session={session}>
      <button
        onClick={onSelect}
        className={cn(
          `grid h-11 w-full ${LIST_GRID} items-center gap-4 border-b border-gray-a300 px-4 text-left text-label-13 transition-colors last:border-b-0`,
          selected ? "bg-gray-a200" : "hover:bg-gray-a100",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <StatusDot status={session.status} />
          {agent && <AgentIcon provider={agent.provider} size={18} />}
          <span className="min-w-0">
            <span className="block truncate font-medium text-gray-1000">{session.title}</span>
          </span>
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
        <ContextUsage value={session.contextUsage} className="hidden @4xl:flex" />
        <span className="tabular text-right text-gray-800">{relativeTime(session.lastActivityAt, now)}</span>
      </button>
    </SessionContextMenu>
  );
}

export const LIST_HEADER = ["Session", "Project", "Branch", "Status", "Duration", "Context", "Activity"];
/** 6 columns when narrow, 7 (with Context) from a 56rem container up. */
export const LIST_GRID =
  "grid-cols-[minmax(180px,2.2fr)_minmax(90px,1fr)_minmax(110px,1.2fr)_96px_80px_72px] @4xl:grid-cols-[minmax(200px,2.2fr)_minmax(110px,1fr)_minmax(130px,1.2fr)_104px_84px_96px_80px]";
