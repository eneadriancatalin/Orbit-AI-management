import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { Toaster, toast } from "sonner";
import { TooltipProvider } from "@/components/ui/overlays";
import { Sidebar } from "@/components/layout/Sidebar";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { GroupDialog } from "@/features/project/GroupDialog";
import { RenameDialog } from "@/features/project/RenameDialog";
import { ImageViewer } from "@/features/images/Images";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { installFocusHandler } from "@/features/notify/notify";
import { ProjectView } from "@/features/project/ProjectView";
import { addProjectFlow } from "@/components/layout/Sidebar";
import { OrbitMark } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { FolderPlus } from "lucide-react";
import { SettingsView } from "@/features/settings/SettingsView";
import { CommandPalette } from "@/features/command/CommandPalette";
import { NewSessionDialog } from "@/features/sessions/NewSessionDialog";
import { useGlobalShortcuts } from "@/lib/useShortcuts";
import { DiffDialog } from "@/features/git/DiffDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { refreshTerminals } from "@/features/terminal/registry";
import { useSettings } from "@/store/settings";
import { api, on, type OpenRequest } from "@/services/backend";
import { tr, useT } from "@/lib/i18n";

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

/** Keeps one broken screen from blanking the whole window. */
class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ORBIT view crashed", error, info.componentStack);
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return <CrashCard message={this.state.error.message} />;
  }
}

function CrashCard({ message }: { message: string }) {
  const t = useT();
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-[480px] rounded-lg bg-bg-100 p-5 shadow-border">
        <h2 className="text-heading-16">{t("Something went wrong in this view")}</h2>
        <p className="mt-1 text-copy-13 text-gray-900">{t("Running agents are not affected. Reload the window to continue.")}</p>
        <pre className="selectable mt-3 max-h-32 overflow-auto rounded-md bg-bg-200 p-2 font-mono text-[11px] text-red-900">{message}</pre>
        <Button className="mt-4" variant="primary" onClick={() => location.reload()}>
          {t("Reload window")}
        </Button>
      </div>
    </div>
  );
}

function Welcome() {
  const t = useT();
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="flex max-w-[420px] flex-col items-center gap-4 text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-bg-100 text-gray-1000 shadow-border">
          <OrbitMark />
        </div>
        <div>
          <h1 className="text-heading-24">{t("Add a project to start")}</h1>
          <p className="mt-2 text-copy-14 text-gray-900">
            {t("Pick a folder you work in. Each project gets its own agent tabs, and you can switch between projects with one click or Ctrl+1…9.")}
          </p>
        </div>
        <Button variant="primary" size="medium" prefix={<FolderPlus className="size-4" />} onClick={addProjectFlow}>
          {t("Add project")}
        </Button>
        <p className="text-label-12 text-gray-800">{t("Tip: right-click a folder in Explorer → Open in ORBIT (enable it in Settings).")}</p>
      </div>
    </div>
  );
}

function MainContent() {
  const route = useUI((s) => s.route);
  const sessions = useWorkspace((s) => s.sessions);
  const projects = useWorkspace((s) => s.projects);
  const groups = useWorkspace((s) => s.groups);
  const loaded = useWorkspace((s) => s.loaded);
  const lastTab = useUI((s) => s.lastTab);
  if (!loaded) return null;
  if (route.kind === "settings") return <SettingsView section={route.section} />;
  if (route.kind === "dashboard") return <DashboardView />;
  if (route.kind === "project" && projects.some((p) => p.id === route.projectId)) return <ProjectView key={route.projectId} projectId={route.projectId} fresh={route.fresh} />;
  if (route.kind === "group" && groups.some((g) => g.id === route.groupId)) return <ProjectView key={`g:${route.groupId}`} groupId={route.groupId} fresh={route.fresh} />;
  if (route.kind === "session") {
    const s = sessions.find((x) => x.id === route.sessionId);
    if (s?.groupId && groups.some((g) => g.id === s.groupId)) return <ProjectView key={`g:${s.groupId}`} groupId={s.groupId} sessionId={s.id} />;
    if (s) return <ProjectView key={s.projectId} projectId={s.projectId} sessionId={s.id} />;
  }
  // Anything else lands on the most recently used project, or the welcome screen.
  if (!projects.length) return <Welcome />;
  const recent = [...sessions].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))[0];
  if (recent?.groupId && groups.some((g) => g.id === recent.groupId)) return <ProjectView key={`g:${recent.groupId}`} groupId={recent.groupId} />;
  const target = (recent && projects.find((p) => p.id === recent.projectId)) ?? projects.find((p) => lastTab[p.id]) ?? projects[0];
  return <ProjectView key={target.id} projectId={target.id} />;
}

/** Show a project ORBIT was asked to open (Explorer "Open in ORBIT"). */
async function showOpenedProject(req: OpenRequest) {
  await api.takePendingOpen().catch(() => null); // consumed
  const ws = useWorkspace.getState();
  await ws.refreshProjects();
  const p = useWorkspace.getState().projects.find((x) => x.id === req.projectId);
  useUI.getState().navigate({ kind: "project", projectId: req.projectId });
  if (req.created && p) toast.success(tr("Added {name}", { name: p.name }), { description: p.path });
}

function useStartup() {
  const load = useWorkspace((s) => s.load);
  const loadSettings = useSettings((s) => s.load);
  useEffect(() => {
    let disposed = false;
    const unsubs: Array<() => void> = [installFocusHandler()];
    void (async () => {
      await Promise.all([load(), loadSettings()]);
      if (disposed) return;
      if (useSettings.getState().values["general.startup"] === "dashboard") {
        useUI.setState({ route: { kind: "dashboard" }, openTerminals: [] });
      }
      // A live route to a session that no longer exists falls back to the dashboard.
      const r = useUI.getState().route;
      if (r.kind === "session" && !useWorkspace.getState().sessions.some((x) => x.id === r.sessionId)) {
        useUI.setState({ route: { kind: "sessions", filter: "all" } });
      }
      const pending = await api.takePendingOpen().catch(() => null);
      if (pending) await showOpenedProject(pending);
      unsubs.push(await on<OpenRequest>("open-project", (req) => void showOpenedProject(req)));
      unsubs.push(await on<string>("open-project-error", (msg) => toast.error(tr("Could not open folder"), { description: msg })));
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
        <main className={route.kind === "settings" ? "min-w-0 flex-1 overflow-auto bg-bg-200" : "flex min-w-0 flex-1 flex-col overflow-hidden bg-bg-100"}>
          <ErrorBoundary resetKey={JSON.stringify(route)}>
            <MainContent />
          </ErrorBoundary>
        </main>
      </div>
      <CommandPalette />
      <NewSessionDialog />
      <DiffDialog />
      <ConfirmDialog />
      <GroupDialog />
      <RenameDialog />
      <ImageViewer />
      <Toaster
        theme={theme === "light" ? "light" : "dark"}
        position="bottom-right"
        toastOptions={{ className: "!rounded-xl !bg-bg-100 !text-gray-1000 !shadow-menu !border-0 !font-sans" }}
      />
    </TooltipProvider>
  );
}
