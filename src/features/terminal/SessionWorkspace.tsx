import { useState } from "react";
import {
  ChevronDown,
  FileDiff,
  FolderOpen,
  GitBranch,
  History,
  Play,
  RotateCcw,
  Send,
  Square,
  Trash2,
  X,
  FolderTree,
} from "lucide-react";
import { toast } from "sonner";
import { useUI } from "@/store/ui";
import { isLive, useWorkspace } from "@/store/workspace";
import { useNow } from "@/lib/useNow";
import { duration, modKey } from "@/lib/format";
import { cn } from "@/lib/cn";
import { api } from "@/services/backend";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { StatusBadge, StatusDot } from "@/components/ui/status";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState, Kbd } from "@/components/ui/primitives";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tooltip } from "@/components/ui/overlays";
import { TerminalPane } from "./TerminalPane";
import { disposeTerminal, resetTerminal } from "./registry";

function TabBar({ activeId }: { activeId: string }) {
  const { openTerminals, openSession, closeTerminal } = useUI();
  const { sessions, agents } = useWorkspace();
  return (
    <div className="flex h-10 shrink-0 items-end gap-0.5 overflow-x-auto border-b border-gray-a400 bg-bg-200 px-2">
      {openTerminals.map((id) => {
        const s = sessions.find((x) => x.id === id);
        if (!s) return null;
        const a = agents.find((x) => x.id === s.agentId);
        const active = id === activeId;
        return (
          <div
            key={id}
            onClick={() => openSession(id)}
            onAuxClick={(e) => e.button === 1 && closeTerminal(id)}
            className={cn(
              "group relative flex h-8 max-w-[220px] cursor-default items-center gap-2 rounded-t-md px-3 text-label-13 transition-colors",
              active ? "bg-bg-100 text-gray-1000 shadow-[0_0_0_1px_var(--ds-gray-alpha-400)] [clip-path:inset(-1px_-1px_0_-1px)]" : "text-gray-900 hover:bg-gray-a100 hover:text-gray-1000",
            )}
          >
            <StatusDot status={s.status} className="size-1.5" />
            {a && <AgentIcon provider={a.provider} size={14} className="rounded-[3px]" />}
            <span className="truncate">{s.title}</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                closeTerminal(id);
              }}
              className={cn("rounded p-0.5 text-gray-800 hover:bg-gray-a200 hover:text-gray-1000", !active && "opacity-0 group-hover:opacity-100")}
              aria-label="Close tab"
            >
              <X className="size-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function Composer({ sessionId, disabled }: { sessionId: string; disabled: boolean }) {
  const [text, setText] = useState("");
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    try {
      await api.sendMessage(sessionId, t);
      setText("");
    } catch (e) {
      toast.error(String(e instanceof Error ? e.message : e));
    }
  };
  return (
    <div className="flex shrink-0 items-end gap-2 border-t border-gray-a400 bg-bg-100 p-3">
      <textarea
        value={text}
        disabled={disabled}
        rows={1}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void send();
          }
        }}
        placeholder={disabled ? "Session is not running" : "Message the agent…  (Enter to send, Shift+Enter for a new line — or type directly in the terminal)"}
        className="max-h-40 min-h-9 flex-1 resize-none rounded-md bg-bg-200 px-3 py-2 text-label-14 text-gray-1000 shadow-border outline-none placeholder:text-gray-700 focus:shadow-focus disabled:opacity-50"
      />
      <Button variant="primary" size="small" className="h-9" disabled={disabled || !text.trim()} onClick={() => void send()} prefix={<Send className="size-3.5" />}>
        Send
      </Button>
    </div>
  );
}

export function SessionWorkspace({ sessionId }: { sessionId: string }) {
  const { sessions, agents, projects, stopSession, resumeSession, deleteSession } = useWorkspace();
  const { openDiff, closeTerminal, ask } = useUI();
  const now = useNow(1000);
  const [focusKey, setFocusKey] = useState(0);
  const session = sessions.find((s) => s.id === sessionId);
  if (!session) {
    return <EmptyState className="h-full" title="Session not found" description="It may have been deleted." />;
  }
  const agent = agents.find((a) => a.id === session.agentId);
  const project = projects.find((p) => p.id === session.projectId);
  const live = isLive(session);

  const relaunch = async (mode: "resume" | "continue" | "new") => {
    try {
      resetTerminal(session.id);
      await resumeSession(session.id, mode);
      setFocusKey((k) => k + 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const stop = async () => {
    const ok = await ask({
      title: "Stop this session?",
      description: `ORBIT sends Ctrl+C to ${agent?.name ?? "the agent"}, then ends its process tree after 2 seconds. Files on disk are not touched.`,
      confirmLabel: "Stop session",
      danger: true,
    });
    if (!ok) return;
    try {
      await stopSession(session.id);
      toast("Stopping session…");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const remove = async () => {
    const ok = await ask({
      title: "Delete session history?",
      description: "Removes this session, its events and saved terminal output from ORBIT. Project files, branches and worktrees are not touched.",
      confirmLabel: "Delete history",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteSession(session.id);
      closeTerminal(session.id);
      disposeTerminal(session.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TabBar activeId={session.id} />
      {/* Header */}
      <div className="flex shrink-0 items-center gap-3 border-b border-gray-a400 bg-bg-100 px-4 py-2.5">
        {agent && <AgentIcon provider={agent.provider} size={28} />}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-heading-14">{session.title}</span>
            <StatusBadge status={session.status} />
          </div>
          <div className="mt-0.5 flex items-center gap-3 truncate text-label-12 text-gray-900">
            <span>{project?.name}</span>
            {session.gitBranch && (
              <span className="flex items-center gap-1 font-mono text-[11px]">
                {session.worktreePath ? <FolderTree className="size-3" /> : <GitBranch className="size-3" />}
                {session.gitBranch}
              </span>
            )}
            <span className="tabular">{duration(session.startedAt, session.endedAt, now)}</span>
            {session.processId && <span className="font-mono text-[11px]">PID {session.processId}</span>}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Tooltip content="Search output" shortcut={`${modKey} F`}>
            <span><Kbd>{modKey} F</Kbd></span>
          </Tooltip>
          <Button size="small" prefix={<FileDiff className="size-4 text-gray-900" />} onClick={() => openDiff(session.id)}>
            Changes
          </Button>
          <Tooltip content="Open folder">
            <IconButton variant="secondary" onClick={() => void api.openFolder({ sessionId: session.id }).catch((e) => toast.error(String(e.message ?? e)))} aria-label="Open folder">
              <FolderOpen className="size-4" />
            </IconButton>
          </Tooltip>
          {live ? (
            <Button size="small" variant="secondary" className="text-red-900" prefix={<Square className="size-3.5" />} onClick={() => void stop()}>
              Stop
            </Button>
          ) : (
            <Menu>
              <MenuTrigger asChild>
                <Button size="small" variant="primary" prefix={<Play className="size-3.5" />} suffix={<ChevronDown className="size-3.5" />}>
                  Relaunch
                </Button>
              </MenuTrigger>
              <MenuContent align="end" className="w-[300px]">
                <MenuItem icon={<History />} disabled={!session.resumable} onSelect={() => void relaunch("resume")}>
                  Resume this conversation{!session.resumable && " (unsupported)"}
                </MenuItem>
                <MenuItem icon={<RotateCcw />} disabled={!agent?.capabilities.continueLast} onSelect={() => void relaunch("continue")}>
                  Continue latest in this folder
                </MenuItem>
                <MenuItem icon={<Play />} onSelect={() => void relaunch("new")}>Start a fresh conversation</MenuItem>
                <MenuSeparator />
                <MenuItem icon={<Trash2 />} danger onSelect={() => void remove()}>Delete session history</MenuItem>
              </MenuContent>
            </Menu>
          )}
        </div>
      </div>
      {/* Terminal */}
      <div className="min-h-0 flex-1 bg-bg-100" style={{ background: "var(--ds-background-100)" }}>
        <TerminalPane sessionId={session.id} focusKey={focusKey} />
      </div>
      <Composer sessionId={session.id} disabled={!live} />
    </div>
  );
}
