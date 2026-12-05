import { useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Command,
  FolderGit2,
  FolderOpen,
  Folder,
  Hourglass,
  Keyboard,
  Layers,
  PanelLeft,
  Pin,
  Plus,
  Settings,
  Trash2,
  Play,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { useUI, type Route } from "@/store/ui";
import { countByStatus, useWorkspace } from "@/store/workspace";
import { OrbitMark } from "@/components/brand/Logo";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { IconButton } from "@/components/ui/button";
import { Kbd } from "@/components/ui/primitives";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  Tooltip,
} from "@/components/ui/overlays";
import { api, runtime } from "@/services/backend";
import { installLabel } from "@/types/domain";
import { useSettings } from "@/store/settings";
import { toast } from "sonner";
import { modKey } from "@/lib/format";

function sameRoute(a: Route, b: Route) {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case "sessions": return a.filter === (b as typeof a).filter;
    case "project": return a.projectId === (b as typeof a).projectId;
    case "agent": return a.agentId === (b as typeof a).agentId;
    case "settings": return (a.section === "shortcuts") === ((b as typeof a).section === "shortcuts");
    case "session": return a.sessionId === (b as typeof a).sessionId;
    case "activity": return true;
  }
}

function NavItem({
  icon,
  label,
  count,
  to,
  collapsed,
  tone,
  trailing,
  muted,
}: {
  icon: ReactNode;
  label: string;
  count?: number;
  to: Route;
  collapsed: boolean;
  tone?: "amber" | "red";
  trailing?: ReactNode;
  muted?: boolean;
}) {
  const route = useUI((s) => s.route);
  const navigate = useUI((s) => s.navigate);
  const active = sameRoute(route, to);
  const btn = (
    <button
      onClick={() => navigate(to)}
      className={cn(
        "group flex h-8 w-full items-center gap-2 rounded-md px-2 text-label-14 transition-colors",
        active ? "bg-gray-a200 text-gray-1000" : "text-gray-900 hover:bg-gray-a100 hover:text-gray-1000",
        collapsed && "justify-center px-0",
      )}
    >
      <span className={cn("flex size-4 shrink-0 items-center justify-center [&_svg]:size-4", active && "text-gray-1000")}>{icon}</span>
      {!collapsed && (
        <>
          <span className={cn("flex-1 truncate text-left", muted && "text-gray-700 line-through")} title={muted ? "Folder not found on disk" : undefined}>{label}</span>
          {trailing}
          {count !== undefined && count > 0 && (
            <span
              className={cn(
                "tabular min-w-5 rounded-full px-1.5 text-center text-[11px] font-medium leading-5",
                tone === "amber"
                  ? "bg-amber-200 text-amber-900"
                  : tone === "red"
                    ? "bg-red-200 text-red-900"
                    : "text-gray-800",
              )}
            >
              {count}
            </span>
          )}
        </>
      )}
    </button>
  );
  return collapsed ? (
    <Tooltip content={label} side="right">
      {btn}
    </Tooltip>
  ) : (
    btn
  );
}

function Section({ title, action, children, collapsed }: { title: string; action?: ReactNode; children: ReactNode; collapsed: boolean }) {
  const [open, setOpen] = useState(true);
  if (collapsed) return <div className="flex flex-col gap-0.5 border-t border-gray-a400 pt-2">{children}</div>;
  return (
    <div className="flex flex-col">
      <div className="group flex h-7 items-center justify-between pl-2 pr-1">
        <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-label-12 font-medium text-gray-800 hover:text-gray-1000">
          {title}
          <ChevronDown className={cn("size-3 transition-transform", !open && "-rotate-90")} />
        </button>
        {action}
      </div>
      {open && <div className="flex flex-col gap-0.5">{children}</div>}
    </div>
  );
}

export function Sidebar() {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const toggleSidebar = useUI((s) => s.toggleSidebar);
  const navigate = useUI((s) => s.navigate);
  const openNewSession = useUI((s) => s.openNewSession);
  const { sessions, projects, agents, source } = useWorkspace();
  const counts = useMemo(() => countByStatus(sessions), [sessions]);

  const sessionsByProject = useMemo(() => {
    const m: Record<string, number> = {};
    for (const s of sessions) if (s.status === "running" || s.status === "waiting") m[s.projectId] = (m[s.projectId] ?? 0) + 1;
    return m;
  }, [sessions]);
  const sessionsByAgent = useMemo(() => {
    const m: Record<string, number> = {};
    for (const s of sessions) if (s.status === "running" || s.status === "waiting") m[s.agentId] = (m[s.agentId] ?? 0) + 1;
    return m;
  }, [sessions]);

  const sortedProjects = [...projects].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || a.name.localeCompare(b.name));

  const ask = useUI((s) => s.ask);
  const { addProject, updateProject, removeProject } = useWorkspace.getState();
  const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));
  const onAdd = () =>
    void addProject(useSettings.getState().values["general.defaultProjectDir"] || undefined)
      .then((p) => {
        if (!p) return;
        navigate({ kind: "project", projectId: p.id });
        toast.success(`Added ${p.name}`, { description: p.git.isRepo ? `Git repository on ${p.git.branch ?? "detached HEAD"}` : "Not a Git repository: worktrees and diffs are unavailable." });
      })
      .catch(err);

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-gray-a400 bg-bg-200 transition-[width] duration-200 ease-out",
        collapsed ? "w-[52px]" : "w-[248px]",
      )}
    >
      {/* Brand */}
      <div className={cn("flex h-12 shrink-0 items-center px-3", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && (
          <div className="flex items-center gap-2 pl-1 text-gray-1000">
            <OrbitMark />
            <span className="text-[13px] font-semibold tracking-[0.18em]">ORBIT</span>
          </div>
        )}
        <Tooltip content={collapsed ? "Expand sidebar" : "Collapse sidebar"} side="right" shortcut={`${modKey} B`}>
          <IconButton size="tiny" onClick={toggleSidebar} aria-label="Toggle sidebar">
            <PanelLeft className="size-4" />
          </IconButton>
        </Tooltip>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden px-2 pb-3 pt-1">
        <Section title="Workspace" collapsed={collapsed}>
          <NavItem collapsed={collapsed} to={{ kind: "sessions", filter: "all" }} icon={<Layers />} label="All Sessions" count={sessions.length} />
          <NavItem collapsed={collapsed} to={{ kind: "sessions", filter: "active" }} icon={<CircleDot />} label="Active" count={counts.running + counts.waiting} />
          <NavItem collapsed={collapsed} to={{ kind: "sessions", filter: "waiting" }} icon={<Hourglass />} label="Waiting for Input" count={counts.waiting} tone="amber" />
          <NavItem collapsed={collapsed} to={{ kind: "sessions", filter: "completed" }} icon={<CheckCircle2 />} label="Completed" count={counts.completed} />
          <NavItem collapsed={collapsed} to={{ kind: "sessions", filter: "failed" }} icon={<AlertTriangle />} label="Failed" count={counts.error} tone="red" />
          <NavItem collapsed={collapsed} to={{ kind: "activity" }} icon={<Activity />} label="Activity" />
        </Section>

        <Section
          title="Projects"
          collapsed={collapsed}
          action={
            <Tooltip content="Add project">
              <IconButton size="tiny" className="size-5 opacity-0 group-hover:opacity-100" onClick={onAdd} aria-label="Add project">
                <Plus className="size-3.5" />
              </IconButton>
            </Tooltip>
          }
        >
          {sortedProjects.map((p) => (
            <ContextMenu key={p.id}>
              <ContextMenuTrigger asChild>
                <div>
                  <NavItem
                    collapsed={collapsed}
                    to={{ kind: "project", projectId: p.id }}
                    icon={p.git.isRepo ? <FolderGit2 /> : <Folder />}
                    muted={!p.exists}
                    label={p.name}
                    count={sessionsByProject[p.id]}
                    trailing={
                      p.git.modified + p.git.untracked > 0 ? (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-700" title={`${p.git.modified} modified, ${p.git.untracked} untracked`} />
                      ) : p.pinned ? (
                        <Pin className="size-3 text-gray-700" />
                      ) : null
                    }
                  />
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem icon={<Play />} onSelect={() => openNewSession({ projectId: p.id })}>New session here</ContextMenuItem>
                <ContextMenuItem icon={<FolderOpen />} onSelect={() => void api.openFolder({ projectId: p.id }).catch(err)}>Open folder</ContextMenuItem>
                <ContextMenuItem icon={<Pin />} onSelect={() => void updateProject(p.id, { pinned: !p.pinned }).catch(err)}>{p.pinned ? "Unpin" : "Pin to top"}</ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem
                  icon={<Trash2 />}
                  danger
                  onSelect={async () => {
                    const ok = await ask({
                      title: `Remove ${p.name} from ORBIT?`,
                      description: "ORBIT forgets this project and its session history. The folder, its files and any branches or worktrees stay on disk untouched.",
                      confirmLabel: "Remove project",
                      danger: true,
                    });
                    if (!ok) return;
                    try {
                      await removeProject(p.id);
                      const r = useUI.getState().route;
                      if (r.kind === "project" && r.projectId === p.id) navigate({ kind: "sessions", filter: "all" });
                    } catch (e) {
                      err(e);
                    }
                  }}
                >
                  Remove from ORBIT
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          ))}
          {!collapsed && (
            <button
              onClick={onAdd}
              className="flex h-8 items-center gap-2 rounded-md px-2 text-label-14 text-gray-800 hover:bg-gray-a100 hover:text-gray-1000"
            >
              <Plus className="size-4" /> Add project
            </button>
          )}
        </Section>

        <Section title="Agents" collapsed={collapsed}>
          {agents.map((a) => (
            <NavItem
              key={a.id}
              collapsed={collapsed}
              to={{ kind: "agent", agentId: a.id }}
              icon={<AgentIcon provider={a.provider} size={16} className="rounded-[4px]" />}
              label={a.name}
              count={sessionsByAgent[a.id]}
              trailing={a.installState !== "installed" ? <span className={cn("text-label-12", a.installState === "broken" ? "text-amber-900" : "text-gray-700")}>{installLabel(a.installState)}</span> : null}
            />
          ))}
        </Section>
      </div>

      {/* Footer */}
      <div className="flex shrink-0 flex-col gap-0.5 border-t border-gray-a400 p-2">
        <NavItem collapsed={collapsed} to={{ kind: "settings", section: "general" }} icon={<Settings />} label="Settings" />
        <NavItem
          collapsed={collapsed}
          to={{ kind: "settings", section: "shortcuts" }}
          icon={<Keyboard />}
          label="Shortcuts"
          trailing={!collapsed ? <Kbd className="h-[18px]">?</Kbd> : undefined}
        />
        {!collapsed ? (
          <button
            onClick={() => navigate({ kind: "settings", section: "general" })}
            className="mt-1 flex h-8 items-center gap-2 rounded-md px-2 text-label-12 text-gray-800 hover:bg-gray-a100"
          >
            <span className={cn("size-1.5 rounded-full", runtime.isDesktop ? "bg-green-700" : "bg-blue-700")} />
            <span className="flex-1 truncate text-left">{runtime.isDesktop ? "Desktop" : "Browser"}</span>
            <span className="font-mono text-[11px] text-gray-700">v0.1.0{source === "preview" ? " · preview" : ""}</span>
          </button>
        ) : (
          <Tooltip content={<span className="flex items-center gap-1"><Command className="size-3" /> v0.1.0</span>} side="right">
            <div className="flex h-8 items-center justify-center">
              <span className={cn("size-1.5 rounded-full", runtime.isDesktop ? "bg-green-700" : "bg-blue-700")} />
            </div>
          </Tooltip>
        )}
      </div>
    </aside>
  );
}
