import { useMemo, type ReactNode } from "react";
import { ArrowUpDown, LayoutGrid, List, Plus, Rows3, Search, SearchX, Inbox, X, FolderPlus, FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { useSettings } from "@/store/settings";
import { api } from "@/services/backend";
import type { Session, SessionStatus } from "@/types/domain";
import { useUI, type GroupKey, type Route, type SortKey } from "@/store/ui";
import { countByStatus, indexById, useWorkspace } from "@/store/workspace";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { EmptyState, Input, Segmented } from "@/components/ui/primitives";
import { Menu, MenuCheckItem, MenuContent, MenuLabel, MenuTrigger } from "@/components/ui/overlays";
import { STATUS, StatusDot } from "@/components/ui/status";
import { LIST_GRID, LIST_HEADER, SessionCard, SessionRow } from "./SessionCard";
import { AgentIcon } from "@/components/brand/AgentIcon";

const STATUS_ORDER: SessionStatus[] = ["waiting", "error", "running", "idle", "stopped", "completed"];

function routeFilter(route: Route) {
  return (s: Session): boolean => {
    switch (route.kind) {
      case "sessions":
        switch (route.filter) {
          case "all": return true;
          case "active": return s.status === "running" || s.status === "waiting";
          case "waiting": return s.status === "waiting";
          case "completed": return s.status === "completed" || s.status === "stopped";
          case "failed": return s.status === "error";
        }
        return true;
      case "project": return s.projectId === route.projectId;
      case "agent": return s.agentId === route.agentId;
      default: return true;
    }
  };
}

function sorter(key: SortKey) {
  return (a: Session, b: Session) => {
    switch (key) {
      case "activity": return b.lastActivityAt.localeCompare(a.lastActivityAt);
      case "started": return b.startedAt.localeCompare(a.startedAt);
      case "status": return STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
      case "title": return a.title.localeCompare(b.title);
    }
  };
}

/* ---------------- Overview metrics ---------------- */

function Metric({
  label,
  value,
  status,
  onClick,
  hint,
}: {
  label: string;
  value: number;
  status: SessionStatus;
  onClick: () => void;
  hint: string;
}) {
  const attention = (status === "waiting" || status === "error") && value > 0;
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-gray-a100",
      )}
    >
      <span className="flex items-center gap-2 text-label-13 text-gray-900">
        <StatusDot status={status} />
        {label}
      </span>
      <span className="flex items-baseline gap-2">
        <span className={cn("tabular text-heading-24", attention && STATUS[status].text)}>{value}</span>
        <span className="truncate text-label-12 text-gray-800">{hint}</span>
      </span>
    </button>
  );
}

function Overview({ sessions }: { sessions: Session[] }) {
  const navigate = useUI((s) => s.navigate);
  const c = countByStatus(sessions);
  return (
    <div className="grid grid-cols-4 divide-x divide-gray-a400 overflow-hidden rounded-lg bg-bg-100 shadow-border">
      <Metric label="Running" value={c.running} status="running" hint="agents working" onClick={() => navigate({ kind: "sessions", filter: "active" })} />
      <Metric label="Needs input" value={c.waiting} status="waiting" hint={c.waiting ? "awaiting you" : "all clear"} onClick={() => navigate({ kind: "sessions", filter: "waiting" })} />
      <Metric label="Finished" value={c.completed + c.stopped} status="completed" hint="completed or stopped" onClick={() => navigate({ kind: "sessions", filter: "completed" })} />
      <Metric label="Errors" value={c.error} status="error" hint={c.error ? "need review" : "none"} onClick={() => navigate({ kind: "sessions", filter: "failed" })} />
    </div>
  );
}

/* ---------------- Toolbar ---------------- */

const SORT_LABELS: Record<SortKey, string> = { activity: "Last activity", started: "Started", status: "Status", title: "Title" };
const GROUP_LABELS: Record<GroupKey, string> = { none: "No grouping", project: "Project", agent: "Agent", status: "Status" };

function Toolbar({ total, shown }: { total: number; shown: number }) {
  const { viewMode, setViewMode, sort, setSort, group, setGroup, query, setQuery } = useUI();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter sessions…"
        prefix={<Search className="size-4" />}
        suffix={
          query ? (
            <button onClick={() => setQuery("")} className="text-gray-700 hover:text-gray-1000" aria-label="Clear filter">
              <X className="size-3.5" />
            </button>
          ) : undefined
        }
        wrapperClassName="w-[260px]"
      />
      <span className="tabular px-1 text-label-13 text-gray-800">
        {shown === total ? `${total} sessions` : `${shown} of ${total}`}
      </span>
      <div className="ml-auto flex items-center gap-2">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="secondary" prefix={<Rows3 className="size-4 text-gray-900" />}>
              {group === "none" ? "Group" : GROUP_LABELS[group]}
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuLabel>Group by</MenuLabel>
            {(Object.keys(GROUP_LABELS) as GroupKey[]).map((g) => (
              <MenuCheckItem key={g} checked={group === g} onSelect={() => setGroup(g)}>{GROUP_LABELS[g]}</MenuCheckItem>
            ))}
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger asChild>
            <Button variant="secondary" prefix={<ArrowUpDown className="size-4 text-gray-900" />}>{SORT_LABELS[sort]}</Button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuLabel>Sort by</MenuLabel>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <MenuCheckItem key={k} checked={sort === k} onSelect={() => setSort(k)}>{SORT_LABELS[k]}</MenuCheckItem>
            ))}
          </MenuContent>
        </Menu>
        <Segmented
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "grid", icon: <LayoutGrid className="size-4" />, title: "Grid view" },
            { value: "list", icon: <List className="size-4" />, title: "List view" },
          ]}
        />
      </div>
    </div>
  );
}

/* ---------------- Collection ---------------- */

function GroupHeader({ icon, label, count }: { icon?: ReactNode; label: string; count: number }) {
  return (
    <div className="flex items-center gap-2 pb-2 pt-1 text-label-13 font-medium text-gray-1000">
      {icon}
      {label}
      <span className="tabular font-normal text-gray-800">{count}</span>
    </div>
  );
}

export function SessionsView() {
  const route = useUI((s) => s.route);
  const { viewMode, sort, group, query, setQuery, selectedSessionId, selectSession, openNewSession } = useUI();
  const { sessions, projects, agents, loaded } = useWorkspace();
  const now = useNow(1000);

  const projectById = useMemo(() => indexById(projects), [projects]);
  const agentById = useMemo(() => indexById(agents), [agents]);

  const scoped = useMemo(() => sessions.filter(routeFilter(route)), [sessions, route]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? scoped.filter((s) =>
          [s.title, s.initialPrompt, s.gitBranch, projectById[s.projectId]?.name, agentById[s.agentId]?.name, s.model]
            .filter(Boolean)
            .some((f) => f!.toLowerCase().includes(q)),
        )
      : scoped;
    return [...filtered].sort(sorter(sort));
  }, [scoped, query, sort, projectById, agentById]);

  const groups = useMemo(() => {
    if (group === "none") return [{ key: "all", label: "", icon: undefined as ReactNode, items: visible }];
    const map = new Map<string, Session[]>();
    for (const s of visible) {
      const k = group === "project" ? s.projectId : group === "agent" ? s.agentId : s.status;
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    let keys = [...map.keys()];
    if (group === "status") keys = STATUS_ORDER.filter((k) => map.has(k));
    return keys.map((k) => ({
      key: k,
      label: group === "project" ? projectById[k]?.name ?? k : group === "agent" ? agentById[k]?.name ?? k : STATUS[k as SessionStatus].label,
      icon:
        group === "agent" && agentById[k] ? <AgentIcon provider={agentById[k].provider} size={16} /> :
        group === "status" ? <StatusDot status={k as SessionStatus} /> : undefined,
      items: map.get(k)!,
    }));
  }, [visible, group, projectById, agentById]);

  const showOverview = route.kind === "sessions" && route.filter === "all";
  const scopedProject = route.kind === "project" ? projectById[route.projectId] : undefined;
  const scopedAgent = route.kind === "agent" ? agentById[route.agentId] : undefined;

  if (!loaded) {
    return (
      <div className="flex flex-col gap-4 p-6">
        <div className="h-[84px] animate-pulse rounded-lg bg-gray-a100" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[176px] animate-pulse rounded-lg bg-gray-a100" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 p-6">
      {showOverview && <Overview sessions={sessions} />}
      {scopedProject && <ProjectHeader projectId={scopedProject.id} />}
      {scopedAgent && scopedAgent.installState !== "installed" && (
        <div className="flex items-center justify-between gap-4 rounded-lg bg-amber-100 px-4 py-3 text-copy-13 text-amber-900 shadow-[0_0_0_1px_var(--ds-amber-400)]">
          <span>
            <b className="font-medium">{scopedAgent.name}</b> was not found on this machine. Install the CLI, or set a custom executable path in Settings → Agents.
          </span>
          <Button size="tiny" variant="secondary" onClick={() => useUI.getState().navigate({ kind: "settings", section: "agents" })}>
            Configure
          </Button>
        </div>
      )}

      <Toolbar total={scoped.length} shown={visible.length} />

      {visible.length === 0 ? (
        <div className="rounded-lg bg-bg-100 shadow-border">
          {query ? (
            <EmptyState
              icon={<SearchX className="size-5" />}
              title="No matching sessions"
              description={<>Nothing matches “{query}”. Try a branch, model, project or agent name.</>}
              action={<Button onClick={() => setQuery("")}>Clear filter</Button>}
            />
          ) : projects.length === 0 ? (
            <EmptyState
              icon={<FolderPlus className="size-5" />}
              title="Add your first project"
              description="Pick a folder you work in. ORBIT detects Git automatically and runs agents inside it. You can also right-click a folder in Explorer → Open in ORBIT (enable it in Settings → General)."
              action={
                <Button
                  variant="primary"
                  prefix={<FolderPlus className="size-4" />}
                  onClick={() =>
                    void useWorkspace
                      .getState()
                      .addProject(useSettings.getState().values["general.defaultProjectDir"] || undefined)
                      .then((p) => p && useUI.getState().navigate({ kind: "project", projectId: p.id }))
                      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)))
                  }
                >
                  Add project
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Inbox className="size-5" />}
              title="No sessions here yet"
              description="Start an agent in one of your projects and it will show up here in real time."
              action={
                <Button
                  variant="primary"
                  prefix={<Plus className="size-4" />}
                  onClick={() => openNewSession({ projectId: scopedProject?.id, agentId: scopedAgent?.id })}
                >
                  New Session
                </Button>
              }
            />
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.key}>
              {group !== "none" && <GroupHeader icon={g.icon} label={g.label} count={g.items.length} />}
              {viewMode === "grid" ? (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3">
                  {g.items.map((s) => (
                    <SessionCard
                      key={s.id}
                      session={s}
                      agent={agentById[s.agentId]}
                      project={projectById[s.projectId]}
                      selected={selectedSessionId === s.id}
                      now={now}
                      onSelect={() => selectSession(selectedSessionId === s.id ? null : s.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="@container overflow-hidden rounded-lg bg-bg-100 shadow-border">
                  <div>
                    <div className={`grid h-9 ${LIST_GRID} items-center gap-4 border-b border-gray-a400 bg-bg-200 px-4 text-label-12 text-gray-900`}>
                      {LIST_HEADER.map((h, i) => (
                        <span key={h} className={cn(i === LIST_HEADER.length - 1 && "text-right", h === "Model" && "hidden @4xl:block")}>{h}</span>
                      ))}
                    </div>
                    {g.items.map((s) => (
                      <SessionRow
                        key={s.id}
                        session={s}
                        agent={agentById[s.agentId]}
                        project={projectById[s.projectId]}
                        selected={selectedSessionId === s.id}
                        now={now}
                        onSelect={() => selectSession(selectedSessionId === s.id ? null : s.id)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Project header ---------------- */

import { ArrowDown, ArrowUp, FolderGit2, Folder, GitBranch } from "lucide-react";

function ProjectHeader({ projectId }: { projectId: string }) {
  const project = useWorkspace((s) => s.projects.find((p) => p.id === projectId));
  const openNewSession = useUI((s) => s.openNewSession);
  if (!project) return null;
  const g = project.git;
  return (
    <div className="flex items-center gap-4 rounded-lg bg-bg-100 p-4 shadow-border">
      <div className="flex size-10 items-center justify-center rounded-lg bg-gray-100 text-gray-1000 shadow-border">
        {g.isRepo ? <FolderGit2 className="size-5" /> : <Folder className="size-5" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-heading-16">{project.name}</div>
        <div className="selectable truncate font-mono text-[12px] text-gray-900" title={project.path}>{project.path}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[12px] text-gray-900">
          {!project.exists ? (
            <span className="text-red-900">Folder not found on disk</span>
          ) : g.isRepo ? (
            <>
              <span className="flex items-center gap-1"><GitBranch className="size-3.5 text-gray-700" />{g.branch ?? "detached"}</span>
              <span className="flex items-center gap-0.5" title="ahead / behind"><ArrowUp className="size-3" />{g.ahead}<ArrowDown className="ml-1 size-3" />{g.behind}</span>
              <span className={g.modified + g.untracked ? "text-amber-900" : ""}>{g.modified} modified · {g.untracked} untracked</span>
            </>
          ) : (
            <span className="font-sans text-label-13 text-gray-800">Not a Git repository</span>
          )}
        </div>
      </div>
      <Button
        variant="secondary"
        prefix={<FolderOpen className="size-4" />}
        disabled={!project.exists}
        onClick={() => void api.openFolder({ projectId: project.id }).catch((e) => toast.error(e instanceof Error ? e.message : String(e)))}
      >
        Open folder
      </Button>
      <Button variant="primary" prefix={<Plus className="size-4" />} disabled={!project.exists} onClick={() => openNewSession({ projectId: project.id })}>
        New Session
      </Button>
    </div>
  );
}
