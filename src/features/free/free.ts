import { homeDir } from "@tauri-apps/api/path";
import { toast } from "sonner";
import { api } from "@/services/backend";
import { tr } from "@/lib/i18n";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

/**
 * "Free": agents that belong to no project. Behind the scenes it is an ordinary project on the
 * user's home folder (so sessions, history and the dashboard work unchanged), hidden from the
 * project list and shown as its own row under Dashboard.
 */
export function useFreeProjectId() {
  return useSettings((s) => s.values["general.freeProjectId"]);
}

const norm = (p: string) => p.replace(/[\\/]+$/, "").toLowerCase();

export async function openFree() {
  try {
    const settings = useSettings.getState();
    const ws = useWorkspace.getState();
    let p = ws.projects.find((x) => x.id === settings.values["general.freeProjectId"]);
    if (!p) {
      const home = await homeDir();
      p = ws.projects.find((x) => norm(x.path) === norm(home)) ?? (await api.addProject(home));
      p = await api.updateProject(p.id, { name: tr("Free") });
      const created = p;
      useWorkspace.setState((s) => ({ projects: [...s.projects.filter((x) => x.id !== created.id), created] }));
      await settings.set("general.freeProjectId", p.id);
    }
    useUI.getState().navigate({ kind: "project", projectId: p.id });
  } catch (e) {
    toast.error(e instanceof Error ? e.message : String(e));
  }
}
