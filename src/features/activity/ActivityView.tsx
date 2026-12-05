import { useMemo, useState } from "react";
import { Activity, Filter } from "lucide-react";
import type { SessionEventType } from "@/types/domain";
import { useUI } from "@/store/ui";
import { indexById, useWorkspace } from "@/store/workspace";
import { useNow } from "@/lib/useNow";
import { clockTime, relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { EmptyState, Segmented } from "@/components/ui/primitives";
import { Menu, MenuCheckItem, MenuContent, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlays";
import { AgentIcon } from "@/components/brand/AgentIcon";

const TYPE_META: Record<SessionEventType, { label: string; dot: string }> = {
  "session.started": { label: "Started", dot: "bg-green-700" },
  "session.completed": { label: "Completed", dot: "bg-gray-1000" },
  "session.waiting": { label: "Waiting", dot: "bg-amber-700" },
  "session.error": { label: "Error", dot: "bg-red-700" },
  "session.stopped": { label: "Stopped", dot: "bg-gray-600" },
  "files.modified": { label: "Files", dot: "bg-blue-700" },
  "git.branch_created": { label: "Branch", dot: "bg-purple-700" },
  "git.worktree_created": { label: "Worktree", dot: "bg-teal-700" },
};

type Range = "today" | "7d" | "all";

export function ActivityView() {
  const { events, sessions, agents, projects } = useWorkspace();
  const selectSession = useUI((s) => s.selectSession);
  const now = useNow(15_000);
  const [range, setRange] = useState<Range>("all");
  const [types, setTypes] = useState<Set<SessionEventType>>(new Set());
  const [agentIds, setAgentIds] = useState<Set<string>>(new Set());
  const [projectIds, setProjectIds] = useState<Set<string>>(new Set());

  const sessionById = useMemo(() => indexById(sessions), [sessions]);
  const agentById = useMemo(() => indexById(agents), [agents]);
  const projectById = useMemo(() => indexById(projects), [projects]);

  const toggle = <T,>(set: Set<T>, v: T, apply: (s: Set<T>) => void) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    apply(n);
  };

  const filtered = useMemo(() => {
    const cutoff = range === "today" ? new Date(new Date().setHours(0, 0, 0, 0)).getTime() : range === "7d" ? now - 7 * 864e5 : 0;
    return events
      .filter((e) => {
        const s = sessionById[e.sessionId];
        if (new Date(e.timestamp).getTime() < cutoff) return false;
        if (types.size && !types.has(e.type)) return false;
        if (agentIds.size && (!s || !agentIds.has(s.agentId))) return false;
        if (projectIds.size && (!s || !projectIds.has(s.projectId))) return false;
        return true;
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [events, sessionById, range, types, agentIds, projectIds, now]);

  const activeFilters = types.size + agentIds.size + projectIds.size;

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-5 p-6">
      <div className="flex items-center gap-2">
        <Segmented<Range>
          value={range}
          onChange={setRange}
          options={[
            { value: "today", label: "Today" },
            { value: "7d", label: "7 days" },
            { value: "all", label: "All time" },
          ]}
        />
        <Menu>
          <MenuTrigger asChild>
            <Button variant="secondary" prefix={<Filter className="size-4 text-gray-900" />}>
              Filter{activeFilters ? ` · ${activeFilters}` : ""}
            </Button>
          </MenuTrigger>
          <MenuContent className="max-h-[60vh] overflow-y-auto">
            <MenuLabel>Event type</MenuLabel>
            {(Object.keys(TYPE_META) as SessionEventType[]).map((t) => (
              <MenuCheckItem key={t} checked={types.has(t)} onSelect={() => toggle(types, t, setTypes)}>{TYPE_META[t].label}</MenuCheckItem>
            ))}
            <MenuSeparator />
            <MenuLabel>Agent</MenuLabel>
            {agents.map((a) => (
              <MenuCheckItem key={a.id} checked={agentIds.has(a.id)} onSelect={() => toggle(agentIds, a.id, setAgentIds)}>{a.name}</MenuCheckItem>
            ))}
            <MenuSeparator />
            <MenuLabel>Project</MenuLabel>
            {projects.map((p) => (
              <MenuCheckItem key={p.id} checked={projectIds.has(p.id)} onSelect={() => toggle(projectIds, p.id, setProjectIds)}>{p.name}</MenuCheckItem>
            ))}
          </MenuContent>
        </Menu>
        {activeFilters > 0 && (
          <Button variant="tertiary" onClick={() => { setTypes(new Set()); setAgentIds(new Set()); setProjectIds(new Set()); }}>
            Clear
          </Button>
        )}
        <span className="tabular ml-auto text-label-13 text-gray-800">{filtered.length} events</span>
      </div>

      <div className="overflow-hidden rounded-lg bg-bg-100 shadow-border">
        {filtered.length === 0 ? (
          <EmptyState icon={<Activity className="size-5" />} title="No activity" description="Events from your agents appear here in real time." />
        ) : (
          filtered.map((e) => {
            const s = sessionById[e.sessionId];
            const a = s && agentById[s.agentId];
            const p = s && projectById[s.projectId];
            return (
              <button
                key={e.id}
                onClick={() => s && selectSession(s.id)}
                className="grid w-full grid-cols-[64px_20px_1fr_auto] items-center gap-3 border-b border-gray-a300 px-4 py-3 text-left last:border-b-0 hover:bg-gray-a100"
              >
                <span className="tabular font-mono text-[12px] text-gray-800">{clockTime(e.timestamp)}</span>
                <span className="flex justify-center"><span className={cn("size-2 rounded-full", TYPE_META[e.type].dot)} /></span>
                <span className="min-w-0">
                  <span className="block truncate text-label-14">{e.content}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-label-12 text-gray-900">
                    {a && <AgentIcon provider={a.provider} size={14} className="rounded-[3px]" />}
                    <span className="truncate">{s?.title}</span>
                    <span className="text-gray-600">·</span>
                    <span>{p?.name}</span>
                  </span>
                </span>
                <span className="tabular text-label-12 text-gray-800">{relativeTime(e.timestamp, now)}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
