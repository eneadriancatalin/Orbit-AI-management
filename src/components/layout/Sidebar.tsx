import { Fragment, useEffect, useMemo } from "react";
import { FolderOpen, Pin, Play, Plus, Settings, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { useSettings } from "@/store/settings";
import { api } from "@/services/backend";
import { OrbitMark } from "@/components/brand/Logo";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger, Tooltip } from "@/components/ui/overlays";
import { quickStart } from "@/features/project/ProjectView";
import { ProjectIcon } from "@/features/project/ProjectIcon";
import { StatusDot } from "@/components/ui/status";
import { isLive } from "@/store/workspace";
import { UpdateButton } from "@/features/update/UpdateButton";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

/** The project the current route belongs to (also for a session route). */
export function useCurrentProjectId(): string | undefined {
  const route = useUI((s) => s.route);
  const sessions = useWorkspace((s) => s.sessions);
  if (route.kind === "project") return route.projectId;
  if (route.kind === "session") return sessions.find((s) => s.id === route.sessionId)?.projectId;
  return undefined;
}

export function addProjectFlow() {
  void useWorkspace
    .getState()
    .addProject(useSettings.getState().values["general.defaultProjectDir"] || undefined)
    .then((p) => p && useUI.getState().navigate({ kind: "project", projectId: p.id }))
    .catch(err);
}

export function Sidebar() {
  const navigate = useUI((s) => s.navigate);
  const route = useUI((s) => s.route);
  const ask = useUI((s) => s.ask);
  const projects = useWorkspace((s) => s.projects);
  const sessions = useWorkspace((s) => s.sessions);
  const currentId = useCurrentProjectId();
  const openSession = useUI((s) => s.openSession);
  const liveByProject = useMemo(() => {
    const m: Record<string, typeof sessions> = {};
    for (const s of sessions) if (isLive(s)) (m[s.projectId] ??= []).push(s);
    for (const k of Object.keys(m)) m[k].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    return m;
  }, [sessions]);

  const sorted = useMemo(() => [...projects].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name)), [projects]);

  // Activity per project: amber = an agent waits for you, green = working.
  const activity = useMemo(() => {
    const m: Record<string, "waiting" | "running"> = {};
    for (const s of sessions) {
      if (s.status === "waiting") m[s.projectId] = "waiting";
      else if (s.status === "running" && m[s.projectId] !== "waiting") m[s.projectId] = "running";
    }
    return m;
  }, [sessions]);

  // Ctrl+1…9 switches projects (also while typing in a terminal).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > 9) return;
      const p = sorted[n - 1];
      if (!p) return;
      e.preventDefault();
      e.stopPropagation();
      navigate({ kind: "project", projectId: p.id });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [sorted, navigate]);

  const remove = async (id: string, name: string) => {
    const ok = await ask({
      title: `Remove ${name} from ORBIT?`,
      description: "ORBIT forgets the project and its session history. The folder and its files stay on disk untouched.",
      confirmLabel: "Remove",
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

  return (
    <aside className="flex h-full w-[232px] shrink-0 flex-col border-r border-gray-a400 bg-bg-200">
      <div className="flex h-12 shrink-0 items-center gap-2 px-4 text-gray-1000">
        <OrbitMark />
        <span className="text-[13px] font-semibold tracking-[0.18em]">ORBIT</span>
      </div>

      <div className="flex items-center justify-between px-4 pb-1 pt-2 text-label-12 font-medium text-gray-800">
        Projects
        <Tooltip content="Add project">
          <button onClick={addProjectFlow} className="rounded p-0.5 hover:bg-gray-a200 hover:text-gray-1000" aria-label="Add project">
            <Plus className="size-3.5" />
          </button>
        </Tooltip>
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3">
        {sorted.map((p, i) => {
          const active = p.id === currentId;
          const act = activity[p.id];
          return (
            <Fragment key={p.id}>
            <ContextMenu>
              <ContextMenuTrigger asChild>
                <button
                  onClick={() => navigate({ kind: "project", projectId: p.id })}
                  title={p.exists ? p.path : `Folder not found: ${p.path}`}
                  className={cn(
                    "group flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-label-14 transition-colors",
                    active ? "bg-gray-a200 text-gray-1000" : "text-gray-900 hover:bg-gray-a100 hover:text-gray-1000",
                  )}
                >
                  <ProjectIcon project={p} />
                  <span className={cn("min-w-0 flex-1 truncate", !p.exists && "text-gray-700 line-through")}>{p.name}</span>
                  {act && (
                    <span
                      className={cn("size-2 shrink-0 rounded-full", act === "waiting" ? "bg-amber-700" : "animate-pulse bg-green-700")}
                      title={act === "waiting" ? "An agent is waiting for you" : "An agent is working"}
                    />
                  )}
                  {!act && i < 9 && <span className="hidden font-mono text-[10px] text-gray-700 group-hover:inline">Ctrl {i + 1}</span>}
                </button>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem icon={<Play />} onSelect={() => void quickStart(p)}>
                  Start agent here
                </ContextMenuItem>
                <ContextMenuItem icon={<FolderOpen />} onSelect={() => void api.openFolder({ projectId: p.id }).catch(err)}>
                  Open folder
                </ContextMenuItem>
                <ContextMenuItem icon={<Pin />} onSelect={() => void useWorkspace.getState().updateProject(p.id, { pinned: !p.pinned }).catch(err)}>
                  {p.pinned ? "Unpin" : "Pin to top"}
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem icon={<Trash2 />} danger onSelect={() => void remove(p.id, p.name)}>
                  Remove from ORBIT
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
            {liveByProject[p.id]?.map((s) => (
              <button
                key={s.id}
                onClick={() => openSession(s.id)}
                title={s.initialPrompt ?? s.title}
                className="ml-5 flex h-7 items-center gap-2 rounded-md px-2 text-left text-label-12 text-gray-900 hover:bg-gray-a100 hover:text-gray-1000"
              >
                <StatusDot status={s.status} className="size-1.5" />
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
                <span className={cn("shrink-0", s.status === "waiting" ? "text-amber-900" : "text-gray-700")}>{s.status === "waiting" ? "waiting" : "working"}</span>
              </button>
            ))}
            </Fragment>
          );
        })}
        <button onClick={addProjectFlow} className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-label-14 text-gray-800 hover:bg-gray-a100 hover:text-gray-1000">
          <Plus className="size-4" /> Add project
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
          <Settings className="size-4" /> Settings
        </button>
      </div>
    </aside>
  );
}
