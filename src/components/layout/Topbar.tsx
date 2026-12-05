import { useMemo } from "react";
import { ChevronRight, Moon, PanelRight, Plus, Search, Sun } from "lucide-react";
import { useUI, type Route } from "@/store/ui";
import { countByStatus, useWorkspace } from "@/store/workspace";
import { Button, IconButton } from "@/components/ui/button";
import { Badge, Kbd, Separator } from "@/components/ui/primitives";
import { Tooltip } from "@/components/ui/overlays";
import { StatusDot } from "@/components/ui/status";
import { modKey } from "@/lib/format";

const FILTER_TITLES = {
  all: "All Sessions",
  active: "Active",
  waiting: "Waiting for Input",
  completed: "Completed",
  failed: "Failed",
} as const;

const SETTINGS_TITLES = { general: "General", agents: "Agents", terminal: "Terminal", git: "Git", shortcuts: "Keyboard Shortcuts" } as const;

export function useRouteTitle(route: Route): { section: string; title: string } {
  const { projects, agents, sessions } = useWorkspace();
  switch (route.kind) {
    case "sessions": return { section: "Workspace", title: FILTER_TITLES[route.filter] };
    case "project": return { section: "Projects", title: projects.find((p) => p.id === route.projectId)?.name ?? "Project" };
    case "agent": return { section: "Agents", title: agents.find((a) => a.id === route.agentId)?.name ?? "Agent" };
    case "session": return { section: "Terminal", title: sessions.find((x) => x.id === route.sessionId)?.title ?? "Session" };
    case "activity": return { section: "Workspace", title: "Activity" };
    case "settings": return { section: "Settings", title: SETTINGS_TITLES[route.section] };
  }
}

export function Topbar() {
  const route = useUI((s) => s.route);
  const setPaletteOpen = useUI((s) => s.setPaletteOpen);
  const openNewSession = useUI((s) => s.openNewSession);
  const inspectorOpen = useUI((s) => s.inspectorOpen);
  const toggleInspector = useUI((s) => s.toggleInspector);
  const theme = useUI((s) => s.theme);
  const setTheme = useUI((s) => s.setTheme);
  const navigate = useUI((s) => s.navigate);
  const { sessions, source } = useWorkspace();
  const counts = useMemo(() => countByStatus(sessions), [sessions]);
  const { section, title } = useRouteTitle(route);
  const isDark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-gray-a400 bg-bg-100 px-4">
      {/* Breadcrumb */}
      <div className="flex min-w-0 items-center gap-1.5 text-label-14">
        <span className="text-gray-900">{section}</span>
        <ChevronRight className="size-3.5 text-gray-600" />
        <span className="truncate font-medium text-gray-1000">{title}</span>
        {source === "preview" && (
          <Tooltip content="Browser preview: sample data, no backend. Run the desktop app for real sessions.">
            <span className="ml-1">
              <Badge tone="blue">Preview data</Badge>
            </span>
          </Tooltip>
        )}
      </div>

      {/* Search / command trigger */}
      <button
        onClick={() => setPaletteOpen(true)}
        className="mx-auto flex h-8 w-full max-w-[420px] items-center gap-2 rounded-md bg-bg-200 px-2.5 text-label-14 text-gray-700 shadow-border transition-shadow hover:shadow-[0_0_0_1px_var(--ds-gray-alpha-500)]"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search sessions, projects, commands…</span>
        <Kbd>{modKey}</Kbd>
        <Kbd>K</Kbd>
      </button>

      {/* Global agent status */}
      <div className="hidden items-center gap-3 text-label-13 lg:flex">
        <Tooltip content="Running sessions">
          <button onClick={() => navigate({ kind: "sessions", filter: "active" })} className="flex items-center gap-1.5 text-gray-900 hover:text-gray-1000">
            <StatusDot status="running" />
            <span className="tabular">{counts.running}</span>
          </button>
        </Tooltip>
        <Tooltip content="Waiting for your input">
          <button onClick={() => navigate({ kind: "sessions", filter: "waiting" })} className="flex items-center gap-1.5 text-gray-900 hover:text-gray-1000">
            <StatusDot status="waiting" />
            <span className="tabular">{counts.waiting}</span>
          </button>
        </Tooltip>
        <Tooltip content="Failed sessions">
          <button onClick={() => navigate({ kind: "sessions", filter: "failed" })} className="flex items-center gap-1.5 text-gray-900 hover:text-gray-1000">
            <StatusDot status="error" />
            <span className="tabular">{counts.error}</span>
          </button>
        </Tooltip>
      </div>

      <Separator vertical className="hidden lg:block" />

      <div className="flex items-center gap-1">
        <Tooltip content={isDark ? "Light theme" : "Dark theme"}>
          <IconButton onClick={() => setTheme(isDark ? "light" : "dark")} aria-label="Toggle theme">
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </IconButton>
        </Tooltip>
        <Tooltip content={inspectorOpen ? "Hide inspector" : "Show inspector"} shortcut={`${modKey} I`}>
          <IconButton active={inspectorOpen} onClick={() => toggleInspector()} aria-label="Toggle inspector">
            <PanelRight className="size-4" />
          </IconButton>
        </Tooltip>
        <Button variant="primary" prefix={<Plus className="size-4" />} onClick={() => openNewSession()} className="ml-1">
          New Session
        </Button>
      </div>
    </header>
  );
}
