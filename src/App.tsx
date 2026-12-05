import { useEffect } from "react";
import { Toaster, toast } from "sonner";
import { TooltipProvider } from "@/components/ui/overlays";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { SessionsView } from "@/features/sessions/SessionsView";
import { Inspector } from "@/components/layout/Inspector";
import { SettingsView } from "@/features/settings/SettingsView";
import { ActivityView } from "@/features/activity/ActivityView";
import { CommandPalette } from "@/features/command/CommandPalette";
import { NewSessionDialog } from "@/features/sessions/NewSessionDialog";
import { useGlobalShortcuts } from "@/lib/useShortcuts";
import { SessionWorkspace } from "@/features/terminal/SessionWorkspace";
import { DiffDialog } from "@/features/git/DiffDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { refreshTerminals } from "@/features/terminal/registry";
import { useSettings } from "@/store/settings";
import { api, on, type OpenRequest } from "@/services/backend";

function useThemeClass() {
  const theme = useUI((s) => s.theme);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
      requestAnimationFrame(() => refreshTerminals());
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

function MainContent() {
  const route = useUI((s) => s.route);
  switch (route.kind) {
    case "sessions":
    case "project":
    case "agent":
      return <SessionsView />;
    case "settings":
      return <SettingsView section={route.section} />;
    case "activity":
      return <ActivityView />;
    case "session":
      return <SessionWorkspace sessionId={route.sessionId} />;
  }
}

/** Show a project ORBIT was asked to open (Explorer "Open in ORBIT"). */
async function showOpenedProject(req: OpenRequest) {
  await api.takePendingOpen().catch(() => null); // consumed
  const ws = useWorkspace.getState();
  await ws.refreshProjects();
  const p = useWorkspace.getState().projects.find((x) => x.id === req.projectId);
  useUI.getState().navigate({ kind: "project", projectId: req.projectId });
  if (req.created && p) toast.success(`Added ${p.name}`, { description: p.path });
}

function useStartup() {
  const load = useWorkspace((s) => s.load);
  const loadSettings = useSettings((s) => s.load);
  useEffect(() => {
    let disposed = false;
    const unsubs: Array<() => void> = [];
    void (async () => {
      await Promise.all([load(), loadSettings()]);
      if (disposed) return;
      if (useSettings.getState().values["general.startup"] === "dashboard") {
        useUI.setState({ route: { kind: "sessions", filter: "all" }, openTerminals: [] });
      }
      // A live route to a session that no longer exists falls back to the dashboard.
      const r = useUI.getState().route;
      if (r.kind === "session" && !useWorkspace.getState().sessions.some((x) => x.id === r.sessionId)) {
        useUI.setState({ route: { kind: "sessions", filter: "all" } });
      }
      const pending = await api.takePendingOpen().catch(() => null);
      if (pending) await showOpenedProject(pending);
      unsubs.push(await on<OpenRequest>("open-project", (req) => void showOpenedProject(req)));
      unsubs.push(await on<string>("open-project-error", (msg) => toast.error("Could not open folder", { description: msg })));
    })();
    return () => {
      disposed = true;
      unsubs.forEach((u) => u());
    };
  }, [load, loadSettings]);
}

export function App() {
  useThemeClass();
  useGlobalShortcuts();
  useStartup();
  const theme = useUI((s) => s.theme);
  const route = useUI((s) => s.route);

  return (
    <TooltipProvider delayDuration={400} skipDelayDuration={200}>
      <div className="flex h-full w-full bg-bg-200 text-gray-1000">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <div className="flex min-h-0 flex-1">
            <main className={route.kind === "session" ? "flex min-w-0 flex-1 flex-col overflow-hidden bg-bg-100" : "min-w-0 flex-1 overflow-auto bg-bg-200"}>
              <MainContent />
            </main>
            {route.kind !== "session" && <Inspector />}
          </div>
        </div>
      </div>
      <CommandPalette />
      <NewSessionDialog />
      <DiffDialog />
      <ConfirmDialog />
      <Toaster
        theme={theme === "light" ? "light" : "dark"}
        position="bottom-right"
        toastOptions={{ className: "!rounded-xl !bg-bg-100 !text-gray-1000 !shadow-menu !border-0 !font-sans" }}
      />
    </TooltipProvider>
  );
}
