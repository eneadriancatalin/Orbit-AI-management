import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, CircleDot, Clock, Hourglass, Layers } from "lucide-react";
import type { ActivityInterval, Project, Session } from "@/types/domain";
import { api } from "@/services/backend";
import { useUI } from "@/store/ui";
import { isLive, useWorkspace } from "@/store/workspace";
import { relativeTime } from "@/lib/format";
import { useT, tr } from "@/lib/i18n";
import { useSettings } from "@/store/settings";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/cn";
import { Segmented } from "@/components/ui/primitives";
import { StatusDot } from "@/components/ui/status";
import { ProjectIcon } from "@/features/project/ProjectIcon";
import { GroupIcons } from "@/features/project/ProjectView";
import { allMembers } from "@/lib/groups";
import { detailText } from "@/lib/detail";

type Range = "today" | "7d" | "30d" | "all";
const HOUR = 3600e3;
const DAY = 24 * HOUR;

/** "3h 25m", "45m", "0m" */
export function fmtSpan(ms: number) {
  const m = Math.round(ms / 60e3);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
}

function startOfDay(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Buckets for the chart: hours of today, or days of the range. */
function buckets(range: Range, now: number, first: number, locale?: string) {
  if (range === "today") {
    const s = startOfDay(now);
    return Array.from({ length: 24 }, (_, h) => ({ start: s + h * HOUR, end: s + (h + 1) * HOUR, label: `${h}`, long: `${h}:00–${h + 1}:00` }));
  }
  const days = range === "7d" ? 7 : range === "30d" ? 30 : Math.min(90, Math.max(7, Math.ceil((now - first) / DAY) + 1));
  const today = startOfDay(now);
  return Array.from({ length: days }, (_, i) => {
    const s = today - (days - 1 - i) * DAY;
    const d = new Date(s);
    return {
      start: s,
      end: s + DAY,
      label: days <= 7 ? d.toLocaleDateString(locale, { weekday: "short" }) : `${d.getDate()}`,
      long: d.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }),
    };
  });
}

/** Milliseconds of `iv` that fall in [from, to). */
const overlap = (iv: { s: number; e: number }, from: number, to: number) => Math.max(0, Math.min(iv.e, to) - Math.max(iv.s, from));

const TILE_TONES = {
  blue: "bg-blue-700/15 text-blue-900",
  purple: "bg-[color-mix(in_srgb,var(--ds-purple-700)_20%,transparent)] text-purple-900",
  green: "bg-green-700/15 text-green-900",
  amber: "bg-amber-700/20 text-amber-900",
};

function Tile({ icon, label, value, hint, tone, color, onClick }: { icon: ReactNode; label: string; value: ReactNode; hint?: string; tone?: string; color: keyof typeof TILE_TONES; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className="flex flex-col gap-2 rounded-xl bg-bg-100 p-4 text-left shadow-border transition-colors enabled:hover:bg-gray-a100"
    >
      <span className="flex items-center gap-2 text-label-13 text-gray-900">
        <span className={cn("flex size-7 items-center justify-center rounded-lg [&>svg]:size-4", TILE_TONES[color])}>{icon}</span>
        {label}
      </span>
      <span className={cn("tabular text-heading-32 leading-none", tone)}>{value}</span>
      {hint && <span className="text-label-12 text-gray-800">{hint}</span>}
    </button>
  );
}

function Panel({ title, right, children, className, accent }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string; accent?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl bg-bg-100 shadow-border", className)}>
      {accent && <div className={cn("h-[3px] shrink-0", accent)} />}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-gray-a300 px-4 text-label-14 font-medium">
        {title}
        {right && <span className="text-label-12 font-normal text-gray-800">{right}</span>}
      </header>
      {children}
    </section>
  );
}

/** Where a session belongs: its group (group agents) or its project. */
function useOwner() {
  const projects = useWorkspace((s) => s.projects);
  const groups = useWorkspace((s) => s.groups);
  return useMemo(() => {
    const byId = new Map(projects.map((p) => [p.id, p]));
    return (s: Session): { key: string; name: string; icon: ReactNode } => {
      const g = s.groupId ? groups.find((x) => x.id === s.groupId) : undefined;
      if (g) return { key: `g:${g.id}`, name: g.name, icon: <GroupIcons members={allMembers(projects, groups, g.id)} max={2} /> };
      const p = byId.get(s.projectId) as Project | undefined;
      return { key: s.projectId, name: p?.name ?? tr("Removed project"), icon: p ? <ProjectIcon project={p} /> : <Layers className="size-4" /> };
    };
  }, [projects, groups]);
}

function SessionRow({ s, right }: { s: Session; right: ReactNode }) {
  const owner = useOwner()(s);
  return (
    <button
      onClick={() => useUI.getState().openSession(s.id)}
      className="flex min-h-12 w-full shrink-0 items-center gap-3 border-b py-1.5 border-gray-a300 px-4 text-left last:border-b-0 hover:bg-gray-a100"
      title={s.initialPrompt ?? s.title}
    >
      {owner.icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-label-13 font-medium text-gray-1000">{owner.name}</span>
        <span className="truncate text-label-12 text-gray-900">{s.title}</span>
        {detailText(s) && <span className={cn("truncate font-mono text-[11px]", s.status === "waiting" ? "text-amber-900" : "text-gray-800")}>{detailText(s)}</span>}
      </span>
      <span className="shrink-0 text-label-12 text-gray-800">{right}</span>
    </button>
  );
}

function Column({ title, icon, sessions, empty, right, accent }: { title: string; icon: ReactNode; sessions: Session[]; empty: string; right: (s: Session) => ReactNode; accent: string }) {
  return (
    <Panel
      accent={accent}
      title={
        <span className="flex items-center gap-2">
          {icon}
          {title}
          <span className="tabular rounded-full bg-gray-a200 px-1.5 text-label-12 text-gray-900">{sessions.length}</span>
        </span>
      }
      className="min-h-[220px]"
    >
      <div className="flex max-h-[320px] flex-col overflow-y-auto">
        {sessions.length === 0 ? <div className="flex flex-1 items-center justify-center py-8 text-label-13 text-gray-800">{empty}</div> : sessions.map((s) => <SessionRow key={s.id} s={s} right={right(s)} />)}
      </div>
    </Panel>
  );
}

function HoursChart({ data }: { data: { label: string; long: string; ms: number }[] }) {
  const t = useT();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.ms), 1);
  // Gridlines at whole hours (or 15-minute steps when the busiest bucket is short).
  const step = max >= 4 * HOUR ? 2 * HOUR : max >= HOUR ? HOUR : 15 * 60e3;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const lines = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const showEvery = data.length > 14 ? Math.ceil(data.length / 10) : 1;
  return (
    <div className="flex gap-3 px-4 pb-3 pt-5">
      <div className="relative h-[180px] w-9 shrink-0">
        {lines.map((v) => (
          <span key={v} className="tabular absolute right-0 -translate-y-1/2 text-[11px] text-gray-800" style={{ bottom: `${(v / top) * 100}%` }}>
            {v >= HOUR ? `${v / HOUR}h` : `${Math.round(v / 60e3)}m`}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-[180px]" onMouseLeave={() => setHover(null)}>
          {lines.map((v) => (
            <div key={v} className={cn("absolute inset-x-0 border-t", v === 0 ? "border-gray-a500" : "border-gray-a200")} style={{ bottom: `${(v / top) * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {data.map((d, i) => (
              <div key={i} className="relative flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)}>
                <div
                  className={cn("w-full max-w-[36px] rounded-t-[4px] bg-blue-700 transition-opacity", hover !== null && hover !== i && "opacity-50")}
                  style={{ height: d.ms > 0 ? `max(2px, ${(d.ms / top) * 100}%)` : 0 }}
                />
                {hover === i && (
                  <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md bg-bg-100 px-2.5 py-1.5 text-label-12 shadow-menu" style={{ bottom: `${(d.ms / top) * 100}%` }}>
                    <div className="text-gray-900">{d.long}</div>
                    <div className="tabular font-medium text-gray-1000">{t("{span} working", { span: fmtSpan(d.ms) })}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-1.5 flex gap-[2px]">
          {data.map((d, i) => (
            <span key={i} className="tabular flex-1 truncate text-center text-[11px] text-gray-800">
              {i % showEvery === 0 ? d.label : ""}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DashboardView() {
  const sessions = useWorkspace((s) => s.sessions);
  const [range, setRange] = useState<Range>("7d");
  const [intervals, setIntervals] = useState<ActivityInterval[]>([]);
  const now = useNow(30_000);
  const owner = useOwner();
  const t = useT();
  const lang = useSettings((s) => s.values["general.language"]);
  const locale = lang === "ro" ? "ro-RO" : undefined;

  // Reload the time data on open, when sessions change state, and every minute.
  const statusKey = sessions.map((s) => s.status).join();
  useEffect(() => {
    let alive = true;
    const load = () => void api.activity().then((d) => alive && setIntervals(d)).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [statusKey]);

  const parsed = useMemo(() => intervals.map((i) => ({ ...i, s: Date.parse(i.start), e: Date.parse(i.end) })), [intervals]);
  const working = useMemo(() => parsed.filter((i) => i.kind === "working"), [parsed]);
  const first = parsed.reduce((m, i) => Math.min(m, i.s), now);
  const from = range === "today" ? startOfDay(now) : range === "7d" ? startOfDay(now) - 6 * DAY : range === "30d" ? startOfDay(now) - 29 * DAY : 0;

  const totalWork = working.reduce((n, i) => n + overlap(i, from, now), 0);
  const totalWait = parsed.filter((i) => i.kind === "waiting").reduce((n, i) => n + overlap(i, from, now), 0);
  const chart = useMemo(
    () => buckets(range, now, first, locale).map((b) => ({ ...b, ms: working.reduce((n, i) => n + overlap(i, b.start, Math.min(b.end, now)), 0) })),
    [range, now, first, working, locale],
  );

  const sessionById = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const perOwner = useMemo(() => {
    const m = new Map<string, { name: string; icon: ReactNode; ms: number; sessions: Set<string>; last: string }>();
    for (const i of working) {
      const ms = overlap(i, from, now);
      const s = sessionById.get(i.sessionId);
      if (!ms || !s) continue;
      const o = owner(s);
      const row = m.get(o.key) ?? { name: o.name, icon: o.icon, ms: 0, sessions: new Set<string>(), last: s.lastActivityAt };
      row.ms += ms;
      row.sessions.add(s.id);
      if (s.lastActivityAt > row.last) row.last = s.lastActivityAt;
      m.set(o.key, row);
    }
    return [...m.values()].sort((a, b) => b.ms - a.ms);
  }, [working, from, now, sessionById, owner]);
  const maxOwner = Math.max(...perOwner.map((r) => r.ms), 1);

  const live = sessions.filter(isLive);
  const waitingNow = live.filter((s) => s.status === "waiting").sort((a, b) => a.lastActivityAt.localeCompare(b.lastActivityAt));
  const workingNow = live.filter((s) => s.status === "running").sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  // Agents that finished their turn (still open, ready for you) first, then ended ones.
  const readyNow = live.filter((s) => s.status === "idle").sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  const finished = [
    ...readyNow,
    ...sessions
      .filter((s) => !isLive(s) && s.endedAt && Date.parse(s.endedAt) >= from)
      .sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? ""))
      .slice(0, 30),
  ];
  const started = sessions.filter((s) => Date.parse(s.startedAt) >= from).length;
  const rangeLabel = range === "today" ? "today" : range === "7d" ? "last 7 days" : range === "30d" ? "last 30 days" : "all time";
  const rangeText = t(rangeLabel);

  return (
    <div className="h-full overflow-y-auto bg-bg-200">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-6 py-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-heading-24">{t("Dashboard")}</h1>
            <p className="text-copy-14 text-gray-900">{t("What your agents are doing and how much they worked, {range}.", { range: rangeText })}</p>
          </div>
          <Segmented<Range>
            value={range}
            onChange={setRange}
            options={[
              { value: "today", label: t("Today") },
              { value: "7d", label: t("7 days") },
              { value: "30d", label: t("30 days") },
              { value: "all", label: t("All") },
            ]}
          />
        </div>

        <div className="grid grid-cols-4 gap-3">
          <Tile color="blue" tone="text-blue-900" icon={<Clock />} label={t("Agents worked")} value={fmtSpan(totalWork)} hint={started === 1 ? t("{range} · {n} session started", { range: rangeText, n: started }) : t("{range} · {n} sessions started", { range: rangeText, n: started })} />
          <Tile color="purple" icon={<Hourglass />} label={t("Waited for you")} value={fmtSpan(totalWait)} hint={t("time agents sat idle waiting for an answer")} />
          <Tile color="green" icon={<CircleDot />} label={t("Working now")} value={workingNow.length} tone={workingNow.length ? "text-green-900" : undefined} hint={workingNow.length ? t("agents producing output") : t("nothing running")} />
          <Tile color="amber" icon={<Hourglass />} label={t("Waiting for you")} value={waitingNow.length} tone={waitingNow.length ? "text-amber-900" : undefined} hint={waitingNow.length ? t("need your answer") : t("all clear")} />
        </div>

        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <Panel title={t("Agent working time")} right={range === "today" ? t("per hour") : t("per day")}>
            <HoursChart data={chart} />
          </Panel>
          <Panel title={t("By project")} right={rangeText}>
            <div className="flex max-h-[250px] flex-col overflow-y-auto">
              {perOwner.length === 0 && <div className="py-10 text-center text-label-13 text-gray-800">{t("No agent time in this period.")}</div>}
              {perOwner.map((r) => (
                <div key={r.name} className="flex h-12 shrink-0 items-center gap-3 border-b border-gray-a300 px-4 last:border-b-0">
                  {r.icon}
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-label-13 text-gray-1000">{r.name}</span>
                      <span className="tabular shrink-0 text-label-13 font-medium text-gray-1000">{fmtSpan(r.ms)}</span>
                    </span>
                    <span className="h-1 overflow-hidden rounded-full bg-gray-a200">
                      <span className="block h-full rounded-full bg-blue-700" style={{ width: `${(r.ms / maxOwner) * 100}%` }} />
                    </span>
                  </span>
                  <span className="tabular w-16 shrink-0 text-right text-label-12 text-gray-800">
                    {r.sessions.size === 1 ? t("{n} session", { n: r.sessions.size }) : t("{n} sessions", { n: r.sessions.size })}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Column
            title={t("Waiting for you")}
            icon={<StatusDot status="waiting" />}
            sessions={waitingNow}
            accent="bg-amber-700"
            empty={t("No agent is waiting for you.")}
            right={(s) => <span className="text-amber-900">{relativeTime(s.lastActivityAt, now)}</span>}
          />
          <Column title={t("Working")} accent="bg-green-700" icon={<StatusDot status="running" />} sessions={workingNow} empty={t("No agent is working right now.")} right={(s) => relativeTime(s.startedAt, now)} />
          <Column
            title={t("Finished")}
            icon={<CheckCircle2 className="size-3.5 text-gray-900" />}
            sessions={finished}
            accent="bg-blue-700"
            empty={rangeLabel === "all time" ? t("Nothing finished yet.") : t("Nothing finished {range}.", { range: rangeText })}
            right={(s) =>
              s.status === "idle" ? <span className="text-blue-900">{t("ready")}</span> : s.status === "error" ? <span className="text-red-900">{t("error")}</span> : relativeTime(s.endedAt!, now)
            }
          />
        </div>

        <p className="text-label-12 text-gray-800">
          {t("Working time counts the stretches when an agent was producing output; it stops a few seconds after the agent goes quiet. Time is recorded only while ORBIT is open.")}
        </p>
      </div>
    </div>
  );
}
