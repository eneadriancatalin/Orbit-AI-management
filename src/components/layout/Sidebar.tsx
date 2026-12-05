import { Fragment, useEffect, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { ChevronRight, FolderOpen, LayoutDashboard, Layers, LogOut, MessageSquare, Pencil, Pin, Play, Plus, Settings, Trash2 } from "lucide-react";
import { openFree, useFreeProjectId } from "@/features/free/free";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { useSettings } from "@/store/settings";
import { api } from "@/services/backend";
import { OrbitMark } from "@/components/brand/Logo";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/overlays";
import { GroupIcons, quickStart, startIn } from "@/features/project/ProjectView";
import { ProjectIcon } from "@/features/project/ProjectIcon";
import { StatusDot } from "@/components/ui/status";
import { isLive } from "@/store/workspace";
import type { Group, Project, Session } from "@/types/domain";
import { UpdateButton } from "@/features/update/UpdateButton";
import { useT } from "@/lib/i18n";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

/** The project the current route belongs to (also for a session route). */
export function useCurrentProjectId(): string | undefined {
  const route = useUI((s) => s.route);
  const sessions = useWorkspace((s) => s.sessions);
  if (route.kind === "project") return route.projectId;
  if (route.kind === "session") {
    const s = sessions.find((x) => x.id === route.sessionId);
    return s?.groupId ? undefined : s?.projectId;
  }
  return undefined;
}

/** The group the current route belongs to (also for a group agent's session). */
export function useCurrentGroupId(): string | undefined {
  const route = useUI((s) => s.route);
  const sessions = useWorkspace((s) => s.sessions);
  if (route.kind === "group") return route.groupId;
  if (route.kind === "session") return sessions.find((s) => s.id === route.sessionId)?.groupId ?? undefined;
  return undefined;
}

export function addProjectFlow() {
  void useWorkspace
    .getState()
    .addProject(useSettings.getState().values["general.defaultProjectDir"] || undefined)
    .then((p) => p && useUI.getState().navigate({ kind: "project", projectId: p.id }))
    .catch(err);
}

function Activity({ list }: { list?: Session[] }) {
  const t = useT();
  if (!list?.length) return null;
  const waiting = list.some((s) => s.status === "waiting");
  return (
    <span
      className={cn("size-2 shrink-0 rounded-full", waiting ? "bg-amber-700" : "animate-pulse bg-green-700")}
      title={waiting ? t("An agent is waiting for you") : t("An agent is working")}
    />
  );
}

function LiveSessions({ list, indent }: { list?: Session[]; indent: string }) {
  const openSession = useUI((s) => s.openSession);
  const t = useT();
  return (
    <>
      {list?.map((s) => (
        <button
          key={s.id}
          onClick={() => openSession(s.id)}
          title={s.initialPrompt ?? s.title}
          className={cn("flex h-7 items-center gap-2 rounded-md px-2 text-left text-label-12 text-gray-900 hover:bg-gray-a100 hover:text-gray-1000", indent)}
        >
          <StatusDot status={s.status} className="size-1.5" />
          <span className="min-w-0 flex-1 truncate">{s.title}</span>
          <span
            className={cn(
              "shrink-0 rounded-full px-1.5 text-[11px] font-medium leading-[18px]",
              s.status === "waiting" ? "bg-amber-700/20 text-amber-900" : "bg-green-700/15 text-green-900",
            )}
          >
            {s.status === "waiting" ? t("waiting") : t("working")}
          </span>
        </button>
      ))}
    </>
  );
}

function Row({ active, onClick, title, children, className }: { active: boolean; onClick: () => void; title?: string; children: ReactNode; className?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        "group relative flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-label-14 transition-colors",
        active
          ? "bg-gray-a200 text-gray-1000 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r before:bg-blue-700"
          : "text-gray-900 hover:bg-gray-a100 hover:text-gray-1000",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Sidebar() {
  const t = useT();
  const navigate = useUI((s) => s.navigate);
  const route = useUI((s) => s.route);
  const ask = useUI((s) => s.ask);
  const collapsed = useUI((s) => s.collapsedGroups);
  const { toggleGroupCollapsed, openGroupDialog } = useUI.getState();
  const projects = useWorkspace((s) => s.projects);
  const groups = useWorkspace((s) => s.groups);
  const sessions = useWorkspace((s) => s.sessions);
  const currentId = useCurrentProjectId();
  const freeId = useFreeProjectId();
  const currentGroup = useCurrentGroupId();
  const waitingCount = sessions.filter((s) => isLive(s) && s.status === "waiting").length;

  // Drag & drop: drag a project onto a group to move it there, onto another
  // ungrouped project to make a new group with both, or out to ungroup it.
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const dragged = dragId ? projects.find((p) => p.id === dragId) : undefined;
  const endDrag = () => {
    setDragId(null);
    setOver(null);
  };
  const dropZone = (key: string, accepts: boolean, onDrop: (p: Project) => void) =>
    accepts && dragged
      ? {
          onDragOver: (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "move";
            if (over !== key) setOver(key);
          },
          onDragLeave: (e: DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === key ? null : o));
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            const p = dragged;
            endDrag();
            onDrop(p);
          },
        }
      : {};
  const moveTo = (p: Project, g: Group | null) => {
    void useWorkspace
      .getState()
      .setProjectGroup(p.id, g?.id ?? null)
      .then(() => {
        if (g && collapsed[g.id]) toggleGroupCollapsed(g.id);
        toast.success(g ? `${p.name} → ${g.name}` : t("{name} is no longer in a group", { name: p.name }));
      })
      .catch(err);
  };

  // Live sessions: per project (own agents) and per group (group agents).
  const { byProject, byGroup } = useMemo(() => {
    const byProject: Record<string, Session[]> = {};
    const byGroup: Record<string, Session[]> = {};
    for (const s of [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
      if (!isLive(s)) continue;
      if (s.groupId) (byGroup[s.groupId] ??= []).push(s);
      else (byProject[s.projectId] ??= []).push(s);
    }
    return { byProject, byGroup };
  }, [sessions]);

  const byName = (a: Project, b: Project) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name);
  const ungrouped = useMemo(() => projects.filter((p) => p.id !== freeId && (!p.groupId || !groups.some((g) => g.id === p.groupId))).sort(byName), [projects, groups, freeId]);
  const members = useMemo(() => {
    const m: Record<string, Project[]> = {};
    for (const p of projects) if (p.groupId) (m[p.groupId] ??= []).push(p);
    for (const k of Object.keys(m)) m[k].sort(byName);
    return m;
  }, [projects]);
  // Order on screen = order for Ctrl+1…9.
  const ordered = useMemo(() => [...ungrouped, ...groups.flatMap((g) => (collapsed[g.id] ? [] : (members[g.id] ?? [])))], [ungrouped, groups, members, collapsed]);

  // Ctrl+1…9 switches projects (also while typing in a terminal).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > 9) return;
      const p = ordered[n - 1];
      if (!p) return;
      e.preventDefault();
      e.stopPropagation();
      navigate({ kind: "project", projectId: p.id });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ordered, navigate]);

  const remove = async (id: string, name: string) => {
    const ok = await ask({
      title: t("Remove {name} from ORBIT?", { name }),
      description: t("ORBIT forgets the project and its session history. The folder and its files stay on disk untouched."),
      confirmLabel: t("Remove"),
      danger: true,
    });
    if (!ok) return;
    try {
      await useWorkspace.getState().removeProject(id);
      if (currentId === id) navigate({ kind: "sessions", filter: "all" });
    } catch (e) {
      err(e);
    }
  };

  const projectRow = (p: Project, inGroup: boolean) => {
    const i = ordered.indexOf(p);
    const live = byProject[p.id];
    return (
      <Fragment key={p.id}>
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", p.name);
                setDragId(p.id);
              }}
              onDragEnd={endDrag}
              className={cn("rounded-md", dragId === p.id && "opacity-40", over === `p:${p.id}` && "shadow-[0_0_0_1.5px_var(--ds-blue-700)]")}
              {...dropZone(`p:${p.id}`, !inGroup && !!dragged && dragged.id !== p.id && !dragged.groupId, (d) => openGroupDialog({ preselect: [p.id, d.id] }))}
            >
              <Row active={p.id === currentId} onClick={() => navigate({ kind: "project", projectId: p.id })} title={p.exists ? p.path : t("Folder not found: {path}", { path: p.path })} className={inGroup ? "pl-7" : undefined}>
                <ProjectIcon project={p} />
                <span className={cn("min-w-0 flex-1 truncate", !p.exists && "text-gray-700 line-through")}>{p.name}</span>
                <Activity list={live} />
                {!live && i >= 0 && i < 9 && <span className="hidden font-mono text-[10px] text-gray-700 group-hover:inline">Ctrl {i + 1}</span>}
              </Row>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem icon={<Play />} onSelect={() => void quickStart(p)}>
              {t("Start agent here")}
            </ContextMenuItem>
            <ContextMenuItem icon={<FolderOpen />} onSelect={() => void api.openFolder({ projectId: p.id }).catch(err)}>
              {t("Open folder")}
            </ContextMenuItem>
            <ContextMenuItem icon={<Pencil />} onSelect={() => useUI.setState({ renameProjectId: p.id })}>
              {t("Rename…")}
            </ContextMenuItem>
            <ContextMenuItem icon={<Pin />} onSelect={() => void useWorkspace.getState().updateProject(p.id, { pinned: !p.pinned }).catch(err)}>
              {p.pinned ? t("Unpin") : t("Pin to top")}
            </ContextMenuItem>
            <ContextMenuSeparator />
            {groups
              .filter((g) => g.id !== p.groupId)
              .map((g) => (
                <ContextMenuItem key={g.id} icon={<Layers />} onSelect={() => void useWorkspace.getState().setProjectGroup(p.id, g.id).catch(err)}>
                  {t("Move to {name}", { name: g.name })}
                </ContextMenuItem>
              ))}
            <ContextMenuItem icon={<Plus />} onSelect={() => openGroupDialog({ preselect: [p.id] })}>
              {t("New group with this project…")}
            </ContextMenuItem>
            {p.groupId && (
              <ContextMenuItem icon={<LogOut />} onSelect={() => void useWorkspace.getState().setProjectGroup(p.id, null).catch(err)}>
                {t("Remove from group")}
              </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem icon={<Trash2 />} danger onSelect={() => void remove(p.id, p.name)}>
              {t("Remove from ORBIT")}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        <LiveSessions list={live} indent={inGroup ? "ml-10" : "ml-5"} />
      </Fragment>
    );
  };

  const groupBlock = (g: Group) => {
    const list = members[g.id] ?? [];
    const open = !collapsed[g.id];
    const live = byGroup[g.id];
    const anyLive = [...(live ?? []), ...list.flatMap((p) => byProject[p.id] ?? [])];
    return (
      <div
        key={g.id}
        className={cn("mt-2 flex flex-col gap-0.5 rounded-lg transition-colors", over === `g:${g.id}` && "bg-blue-700/10 shadow-[0_0_0_1.5px_var(--ds-blue-700)]")}
        {...dropZone(`g:${g.id}`, !!dragged && dragged.groupId !== g.id, (d) => moveTo(d, g))}
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div>
              <Row active={g.id === currentGroup} onClick={() => navigate({ kind: "group", groupId: g.id })} title={t("{name}: one agent across {n} projects", { name: g.name, n: list.length })}>
                <span
                  role="button"
                  aria-label={open ? t("Collapse group") : t("Expand group")}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleGroupCollapsed(g.id);
                  }}
                  className="-ml-1 flex size-5 shrink-0 items-center justify-center rounded text-gray-800 hover:bg-gray-a200 hover:text-gray-1000"
                >
                  <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} />
                </span>
                <GroupIcons members={list} max={2} />
                <span className="min-w-0 flex-1 truncate font-medium">{g.name}</span>
                {!open && <Activity list={anyLive} />}
                {(open || !anyLive.length) && <span className="shrink-0 font-mono text-[11px] text-gray-700">{list.length}</span>}
              </Row>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem icon={<Play />} onSelect={() => void startIn({ kind: "group", group: g, members: list })}>
              {t("Start group agent")}
            </ContextMenuItem>
            <ContextMenuItem icon={<Pencil />} onSelect={() => openGroupDialog({ groupId: g.id })}>
              {t("Edit group…")}
            </ContextMenuItem>
            <ContextMenuItem icon={<ChevronRight />} onSelect={() => toggleGroupCollapsed(g.id)}>
              {open ? t("Collapse") : t("Expand")}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        {open && (
          <>
            <LiveSessions list={live} indent="ml-5" />
            {list.map((p) => projectRow(p, true))}
            {list.length === 0 && <div className="py-1 pl-9 text-label-12 text-gray-700">{t("Empty: right-click → Edit group")}</div>}
          </>
        )}
      </div>
    );
  };

  return (
    <aside className="flex h-full w-[248px] shrink-0 flex-col border-r border-gray-a400 bg-bg-200">
      <div className="flex h-12 shrink-0 items-center gap-2 px-4 text-gray-1000">
        <OrbitMark />
        <span className="text-[13px] font-semibold tracking-[0.18em]">ORBIT</span>
      </div>

      <div className="px-2 pb-1">
        <Row active={route.kind === "dashboard"} onClick={() => navigate({ kind: "dashboard" })}>
          <LayoutDashboard className="size-4" />
          <span className="flex-1">{t("Dashboard")}</span>
          {waitingCount > 0 && (
            <span className="tabular rounded-full bg-amber-700/20 px-1.5 text-label-12 font-medium text-amber-900" title={waitingCount > 1 ? t("{n} agents waiting for you", { n: waitingCount }) : t("{n} agent waiting for you", { n: waitingCount })}>
              {waitingCount}
            </span>
          )}
        </Row>
        <Row active={!!freeId && currentId === freeId} onClick={() => void openFree()} title={t("Agents not tied to any project, started in your user folder")}>
          <MessageSquare className="size-4" />
          <span className="flex-1">{t("Free")}</span>
          {(() => {
            const live = (byProject[freeId] ?? []).filter(isLive);
            if (live.some((s) => s.status === "waiting")) return <span className="size-2 rounded-full bg-amber-700" />;
            if (live.some((s) => s.status === "running")) return <span className="size-2 animate-pulse rounded-full bg-green-700" />;
            return null;
          })()}
        </Row>
      </div>

      <div className="flex items-center justify-between px-4 pb-1 pt-2 text-label-12 font-medium text-gray-800">
        {t("Projects")}
        <Menu>
          <MenuTrigger asChild>
            <button className="rounded p-0.5 hover:bg-gray-a200 hover:text-gray-1000" aria-label={t("Add project or group")}>
              <Plus className="size-3.5" />
            </button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem icon={<FolderOpen />} onSelect={addProjectFlow}>
              {t("Add project…")}
            </MenuItem>
            <MenuItem icon={<Layers />} onSelect={() => openGroupDialog({})}>
              {t("New group…")}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3">
        <div
          className={cn("flex flex-col gap-0.5 rounded-lg transition-colors", dragged?.groupId && "min-h-9", over === "ungrouped" && "bg-blue-700/10 shadow-[0_0_0_1.5px_var(--ds-blue-700)]")}
          {...dropZone("ungrouped", !!dragged?.groupId, (d) => moveTo(d, null))}
        >
          {ungrouped.map((p) => projectRow(p, false))}
          {dragged?.groupId && ungrouped.length === 0 && <div className="flex h-9 items-center px-2.5 text-label-12 text-gray-800">{t("Drop here to remove from the group")}</div>}
        </div>
        {groups.map(groupBlock)}
        {dragged && (
          <div
            className={cn(
              "mt-2 flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-dashed border-gray-a600 text-label-13 text-gray-900 transition-colors",
              over === "new" && "border-blue-700 bg-blue-700/10 text-gray-1000",
            )}
            {...dropZone("new", true, (d) => openGroupDialog({ preselect: [d.id] }))}
          >
            <Layers className="size-4" /> {t("Drop to start a new group")}
          </div>
        )}
        <button onClick={addProjectFlow} className="mt-2 flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-label-14 text-gray-800 hover:bg-gray-a100 hover:text-gray-1000">
          <Plus className="size-4" /> {t("Add project")}
        </button>
      </nav>

      <div className="shrink-0 border-t border-gray-a400 p-2">
        <UpdateButton />
        <button
          onClick={() => navigate({ kind: "settings", section: "general" })}
          className={cn(
            "flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-label-14 transition-colors",
            route.kind === "settings" ? "bg-gray-a200 text-gray-1000" : "text-gray-900 hover:bg-gray-a100 hover:text-gray-1000",
          )}
        >
          <Settings className="size-4" /> {t("Settings")}
        </button>
      </div>
    </aside>
  );
}
