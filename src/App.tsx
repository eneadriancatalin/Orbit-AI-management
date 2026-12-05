import { useEffect } from "react";
import { Toaster } from "sonner";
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

function useThemeClass() {
  const theme = useUI((s) => s.theme);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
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
  }
}

export function App() {
  useThemeClass();
  useGlobalShortcuts();
  const theme = useUI((s) => s.theme);
  const load = useWorkspace((s) => s.load);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <TooltipProvider delayDuration={400} skipDelayDuration={200}>
      <div className="flex h-full w-full bg-bg-200 text-gray-1000">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <div className="flex min-h-0 flex-1">
            <main className="min-w-0 flex-1 overflow-auto bg-bg-200">
              <MainContent />
            </main>
            <Inspector />
          </div>
        </div>
      </div>
      <CommandPalette />
      <NewSessionDialog />
      <Toaster
        theme={theme === "light" ? "light" : "dark"}
        position="bottom-right"
        toastOptions={{ className: "!rounded-xl !bg-bg-100 !text-gray-1000 !shadow-menu !border-0 !font-sans" }}
      />
    </TooltipProvider>
  );
}
