import { Fragment, useEffect, useMemo, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { ArrowUpLeft, ChevronRight, FolderOpen, LayoutDashboard, Layers, LogOut, MessageSquare, Pencil, Pin, Play, Plus, Settings, Trash2 } from "lucide-react";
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
import { allMembers, bySidebarOrder, childGroups, subtreeIds } from "@/lib/groups";
import { detailText } from "@/lib/detail";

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
  const working = list.some((s) => s.status === "running");
  return (
    <span
      className={cn("size-2 shrink-0 rounded-full", waiting ? "bg-amber-700" : working ? "animate-pulse bg-green-700" : "bg-blue-700")}
      title={waiting ? t("An agent is waiting for you") : working ? t("An agent is working") : t("An agent finished and is ready")}
    />
  );
}

/**
 * One branch of the sidebar tree: a vertical guide at `x` (px) coming down
 * from the parent row and a short tick into this row. The last child's guide
 * stops at its tick, like └ in a file tree.
 */
function Branch({ x, last, center = 18, children }: { x: number; last: boolean; center?: number; children: ReactNode }) {
  return (
    <div className="relative">
      {/* -2px: bridge the gap-0.5 between rows so the guide is continuous */}
      <span aria-hidden className="pointer-events-none absolute w-px bg-gray-a500" style={{ left: x, top: -2, height: last ? center + 2 : "calc(100% + 2px)" }} />
      <span aria-hidden className="pointer-events-none absolute h-px bg-gray-a500" style={{ left: x, top: center, width: 7 }} />
      {children}
    </div>
  );
}

/** A parent's live sessions as tree branches; `more`: other children follow them. */
function LiveSessions({ list, x, more = false }: { list?: Session[]; x: number; more?: boolean }) {
  const openSession = useUI((s) => s.openSession);
  const t = useT();
  return (
    <>
      {list?.map((s, i) => (
        <Branch key={s.id} x={x} last={!more && i === list.length - 1} center={14}>
        <button
          key={s.id}
          onClick={() => openSession(s.id)}
          title={[s.title, detailText(s)].filter(Boolean).join(" · ")}
          style={{ marginLeft: x + 10, width: `calc(100% - ${x + 10}px)` }}
          className="flex min-h-7 flex-col justify-center rounded-md px-2 py-1 text-left text-label-12 text-gray-900 hover:bg-gray-a100 hover:text-gray-1000"
        >
          <span className="flex h-5 w-full items-center gap-2">
          <StatusDot status={s.status} className="size-1.5" />
          <span className="min-w-0 flex-1 truncate">{s.title}</span>
          <span
            className={cn(
              "shrink-0 rounded-full px-1.5 text-[11px] font-medium leading-[18px]",
              s.status === "waiting" ? "bg-amber-700/20 text-amber-900" : s.status === "idle" ? "bg-blue-700/15 text-blue-900" : "bg-green-700/15 text-green-900",
            )}
          >
            {s.status === "waiting" ? t("waiting") : s.status === "idle" ? t("ready") : t("working")}
          </span>
          </span>
          {detailText(s) && (
            <span className={cn("block w-full truncate pl-3.5 font-mono text-[11px] leading-4", s.status === "waiting" ? "text-amber-900" : "text-gray-800")}>{detailText(s)}</span>
          )}
        </button>
        </Branch>
      ))}
    </>
  );
}

function Row({ active, onClick, title, children, className, style }: { active: boolean; onClick: () => void; title?: string; children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={style}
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
  // Drag a group onto another group to nest it, or out to the top level.
  const [drag, setDrag] = useState<{ kind: "p" | "g"; id: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // Reordering: drop above or below the row under the pointer.
  const [edge, setEdge] = useState<"before" | "after" | null>(null);
  const dragged = drag?.kind === "p" ? projects.find((p) => p.id === drag.id) : undefined;
  const draggedGroup = drag?.kind === "g" ? groups.find((g) => g.id === drag.id) : undefined;
  const endDrag = () => {
    setDrag(null);
    setOver(null);
    setEdge(null);
  };
  /**
   * A row that takes drops: near its top or bottom edge the item is placed
   * before / after it (`place`); in the middle `middle` runs, when given.
   */
  const rowZone = (key: string, place: ((pos: "before" | "after") => void) | null, middle: (() => void) | null) =>
    drag && (place || middle)
      ? {
          onDragOver: (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "move";
            const r = e.currentTarget.getBoundingClientRect();
            const y = (e.clientY - r.top) / r.height;
            const pos = !place ? null : middle ? (y < 0.3 ? "before" : y > 0.7 ? "after" : null) : y < 0.5 ? "before" : "after";
            if (over !== key) setOver(key);
            if (edge !== pos) setEdge(pos);
          },
          onDragLeave: (e: DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === key ? null : o));
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            const pos = edge;
            endDrag();
            if (pos && place) place(pos);
            else middle?.();
          },
        }
      : {};
  /** The blue insertion line while reordering over this row. */
  const insertLine = (key: string) =>
    over === key && edge ? <span aria-hidden className={cn("pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded-full bg-blue-700", edge === "before" ? "-top-px" : "-bottom-px")} /> : null;
  const dropZone = (key: string, accepts: boolean, onDrop: () => void) =>
    accepts && drag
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
            endDrag();
            onDrop();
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
  /** Put project `p` before/after `target`, in target's group (moving it there if needed). */
  const placeProject = async (p: Project, target: Project, pos: "before" | "after") => {
    const gid = target.groupId && groups.some((g) => g.id === target.groupId) ? target.groupId : null;
    const sibs = (gid ? (members[gid] ?? []) : ungrouped).filter((x) => x.id !== p.id);
    sibs.splice(sibs.findIndex((x) => x.id === target.id) + (pos === "after" ? 1 : 0), 0, p);
    const ws = useWorkspace.getState();
    try {
      if ((p.groupId && groups.some((g) => g.id === p.groupId) ? p.groupId : null) !== gid) await ws.setProjectGroup(p.id, gid);
      await ws.reorder("project", sibs.map((x) => x.id));
    } catch (e) {
      err(e);
    }
  };
  /** Put group `g` before/after `target`, among target's siblings (moving it there if needed). */
  const placeGroup = async (g: Group, target: Group, pos: "before" | "after") => {
    const parent = target.parentId && groups.some((x) => x.id === target.parentId) ? target.parentId : null;
    if (parent && subtreeIds(groups, g.id).has(parent)) return;
    const sibs = childGroups(groups, parent).filter((x) => x.id !== g.id);
    sibs.splice(sibs.findIndex((x) => x.id === target.id) + (pos === "after" ? 1 : 0), 0, g);
    const ws = useWorkspace.getState();
    try {
      if ((g.parentId && groups.some((x) => x.id === g.parentId) ? g.parentId : null) !== parent) await ws.setGroupParent(g.id, parent);
      await ws.reorder("group", sibs.map((x) => x.id));
    } catch (e) {
      err(e);
    }
  };
  const nest = (g: Group, parent: Group | null) => {
    void useWorkspace
      .getState()
      .setGroupParent(g.id, parent?.id ?? null)
      .then(() => {
        if (parent && collapsed[parent.id]) toggleGroupCollapsed(parent.id);
        toast.success(parent ? `${g.name} → ${parent.name}` : t("{name} is now a top-level group", { name: g.name }));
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

  const byName = (a: Project, b: Project) => Number(b.pinned) - Number(a.pinned) || bySidebarOrder(a, b);
  const ungrouped = useMemo(() => projects.filter((p) => p.id !== freeId && (!p.groupId || !groups.some((g) => g.id === p.groupId))).sort(byName), [projects, groups, freeId]);
  const members = useMemo(() => {
    const m: Record<string, Project[]> = {};
    for (const p of projects) if (p.groupId) (m[p.groupId] ??= []).push(p);
    for (const k of Object.keys(m)) m[k].sort(byName);
    return m;
  }, [projects]);
  // Order on screen = order for Ctrl+1…9.
  const ordered = useMemo(() => {
    const walk = (g: Group): Project[] => (collapsed[g.id] ? [] : [...childGroups(groups, g.id).flatMap(walk), ...(members[g.id] ?? [])]);
    return [...ungrouped, ...childGroups(groups, null).flatMap(walk)];
  }, [ungrouped, groups, members, collapsed]);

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

  /** Indent (px) of a row at nesting `level` (0 = top level). */
  const pad = (level: number) => 10 + 18 * level;

  const projectRow = (p: Project, level: number) => {
    const inGroup = level > 0;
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
                setDrag({ kind: "p", id: p.id });
              }}
              onDragEnd={endDrag}
              className={cn("relative rounded-md", drag?.id === p.id && "opacity-40", over === `p:${p.id}` && !edge && "shadow-[0_0_0_1.5px_var(--ds-blue-700)]")}
              {...rowZone(
                `p:${p.id}`,
                dragged && dragged.id !== p.id ? (pos) => void placeProject(dragged, p, pos) : null,
                // Middle of an ungrouped project: a new group with both.
                !inGroup && dragged && dragged.id !== p.id && !dragged.groupId ? () => openGroupDialog({ preselect: [p.id, dragged.id] }) : null,
              )}
            >
              {insertLine(`p:${p.id}`)}
              <Row active={p.id === currentId} onClick={() => navigate({ kind: "project", projectId: p.id })} title={p.exists ? p.path : t("Folder not found: {path}", { path: p.path })} style={{ paddingLeft: pad(level) }}>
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
        <LiveSessions list={live} x={pad(level) + 8} />
      </Fragment>
    );
  };

  const groupBlock = (g: Group, depth: number): ReactNode => {
    const list = members[g.id] ?? [];
    const subs = childGroups(groups, g.id);
    const tree = subtreeIds(groups, g.id);
    const all = allMembers(projects, groups, g.id);
    const open = !collapsed[g.id];
    const live = byGroup[g.id];
    const anyLive = [...[...tree].flatMap((id) => byGroup[id] ?? []), ...all.flatMap((p) => byProject[p.id] ?? [])];
    const accepts = dragged ? dragged.groupId !== g.id : !!draggedGroup && draggedGroup.parentId !== g.id && !subtreeIds(groups, draggedGroup.id).has(g.id);
    const targets = groups.filter((x) => x.id !== g.parentId && !tree.has(x.id));
    return (
      <div
        key={g.id}
        className={cn("flex flex-col gap-0.5 rounded-lg transition-colors", depth === 0 && "mt-2", drag?.id === g.id && "opacity-40", over === `g:${g.id}` && "bg-blue-700/10 shadow-[0_0_0_1.5px_var(--ds-blue-700)]")}
        // A group that doesn't take the item keeps the drag from reaching the groups around it.
        {...(accepts ? dropZone(`g:${g.id}`, true, () => (dragged ? moveTo(dragged, g) : draggedGroup && nest(draggedGroup, g))) : drag ? { onDragOver: (e: DragEvent) => e.stopPropagation() } : {})}
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              draggable
              onDragStart={(e) => {
                e.stopPropagation();
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", g.name);
                setDrag({ kind: "g", id: g.id });
              }}
              onDragEnd={endDrag}
              className={cn("relative rounded-md", over === `h:${g.id}` && !edge && "shadow-[0_0_0_1.5px_var(--ds-blue-700)]")}
              {...(draggedGroup && draggedGroup.id !== g.id && !subtreeIds(groups, draggedGroup.id).has(g.id)
                ? rowZone(`h:${g.id}`, (pos) => void placeGroup(draggedGroup, g, pos), accepts ? () => nest(draggedGroup, g) : null)
                : {})}
            >
              {insertLine(`h:${g.id}`)}
              <Row active={g.id === currentGroup} onClick={() => navigate({ kind: "group", groupId: g.id })} title={t("{name}: one agent across {n} projects", { name: g.name, n: all.length })} style={{ paddingLeft: pad(depth) }}>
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
                <GroupIcons members={all} max={2} />
                <span className="min-w-0 flex-1 truncate font-medium">{g.name}</span>
                {!open && <Activity list={anyLive} />}
                {(open || !anyLive.length) && <span className="shrink-0 font-mono text-[11px] text-gray-700">{all.length}</span>}
              </Row>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem icon={<Play />} onSelect={() => void startIn({ kind: "group", group: g, members: all })}>
              {t("Start group agent")}
            </ContextMenuItem>
            <ContextMenuItem icon={<Pencil />} onSelect={() => openGroupDialog({ groupId: g.id })}>
              {t("Edit group…")}
            </ContextMenuItem>
            <ContextMenuItem icon={<Plus />} onSelect={() => openGroupDialog({ parentId: g.id })}>
              {t("New group inside…")}
            </ContextMenuItem>
            <ContextMenuItem icon={<ChevronRight />} onSelect={() => toggleGroupCollapsed(g.id)}>
              {open ? t("Collapse") : t("Expand")}
            </ContextMenuItem>
            {(targets.length > 0 || g.parentId) && <ContextMenuSeparator />}
            {targets.map((x) => (
              <ContextMenuItem key={x.id} icon={<Layers />} onSelect={() => nest(g, x)}>
                {t("Move to {name}", { name: x.name })}
              </ContextMenuItem>
            ))}
            {g.parentId && (
              <ContextMenuItem icon={<ArrowUpLeft />} onSelect={() => nest(g, null)}>
                {t("Move to top level")}
              </ContextMenuItem>
            )}
          </ContextMenuContent>
        </ContextMenu>
        {open && (
          <>
            <LiveSessions list={live} x={pad(depth) + 6} more={subs.length + list.length > 0} />
            {subs.map((x, i) => (
              <Branch key={x.id} x={pad(depth) + 6} last={i === subs.length - 1 && list.length === 0}>
                {groupBlock(x, depth + 1)}
              </Branch>
            ))}
            {list.map((p, i) => (
              <Branch key={p.id} x={pad(depth) + 6} last={i === list.length - 1}>
                {projectRow(p, depth + 1)}
              </Branch>
            ))}
            {list.length === 0 && subs.length === 0 && (
              <div className="py-1 text-label-12 text-gray-700" style={{ paddingLeft: pad(depth) + 26 }}>
                {t("Empty: right-click → Edit group")}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const canUngroup = !!dragged?.groupId || !!draggedGroup?.parentId;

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
            if (live.length) return <span className="size-2 rounded-full bg-blue-700" />;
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
          className={cn("flex flex-col gap-0.5 rounded-lg transition-colors", canUngroup && "min-h-9", over === "ungrouped" && "bg-blue-700/10 shadow-[0_0_0_1.5px_var(--ds-blue-700)]")}
          {...dropZone("ungrouped", canUngroup, () => (dragged ? moveTo(dragged, null) : draggedGroup && nest(draggedGroup, null)))}
        >
          {ungrouped.map((p) => projectRow(p, 0))}
          {canUngroup && ungrouped.length === 0 && (
            <div className="flex h-9 items-center px-2.5 text-label-12 text-gray-800">{draggedGroup ? t("Drop here to move it to the top level") : t("Drop here to remove from the group")}</div>
          )}
        </div>
        {childGroups(groups, null).map((g) => groupBlock(g, 0))}
        {drag && (
          <div
            className={cn(
              "mt-2 flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-dashed border-gray-a600 text-label-13 text-gray-900 transition-colors",
              over === "new" && "border-blue-700 bg-blue-700/10 text-gray-1000",
            )}
            {...dropZone("new", true, () => openGroupDialog(dragged ? { preselect: [dragged.id] } : { preselectGroups: draggedGroup ? [draggedGroup.id] : [] }))}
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
