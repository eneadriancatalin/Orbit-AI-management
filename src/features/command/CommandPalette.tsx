import { Command } from "cmdk";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { FileDiff, FolderPlus, LayoutDashboard, Moon, Play, RefreshCw, Search, Settings, Square } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { useUI } from "@/store/ui";
import { isLive, useWorkspace } from "@/store/workspace";
import { Kbd } from "@/components/ui/primitives";
import { StatusDot } from "@/components/ui/status";
import { addProjectFlow, useCurrentProjectId } from "@/components/layout/Sidebar";
import { ProjectIcon } from "@/features/project/ProjectIcon";
import { quickStart } from "@/features/project/ProjectView";
import { useT } from "@/lib/i18n";

function Item({ icon, children, onSelect, shortcut, value }: { icon: ReactNode; children: ReactNode; onSelect: () => void; shortcut?: string[]; value?: string }) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex h-10 cursor-default items-center gap-3 rounded-md px-3 text-label-14 text-gray-1000 data-[selected=true]:bg-gray-a200 [&>svg]:size-4 [&>svg]:text-gray-900"
    >
      {icon}
      <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{children}</span>
      {shortcut && (
        <span className="flex gap-1">
          {shortcut.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
        </span>
      )}
    </Command.Item>
  );
}

function Group({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <Command.Group
      heading={heading}
      className="px-2 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-label-12 [&_[cmdk-group-heading]]:text-gray-900"
    >
      {children}
    </Command.Group>
  );
}

export function CommandPalette() {
  const t = useT();
  const open = useUI((s) => s.paletteOpen);
  const setOpen = useUI((s) => s.setPaletteOpen);
  const ui = useUI();
  const { sessions, projects } = useWorkspace();
  const currentId = useCurrentProjectId();
  const current = projects.find((p) => p.id === currentId);
  const route = ui.route;
  const activeSession = route.kind === "session" ? sessions.find((s) => s.id === route.sessionId) : undefined;
  const live = sessions.filter(isLive);
  const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/40" />
        <DialogPrimitive.Content className="fixed left-1/2 top-[14vh] z-50 w-[600px] max-w-[calc(100vw-32px)] -translate-x-1/2 animate-pop-in overflow-hidden rounded-xl bg-bg-100 shadow-modal outline-none">
          <DialogPrimitive.Title className="sr-only">{t("Command palette")}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{t("Switch projects and run commands")}</DialogPrimitive.Description>
          <Command loop className="flex flex-col">
            <div className="flex h-14 items-center gap-3 border-b border-gray-a400 px-4">
              <Search className="size-4 text-gray-900" />
              <Command.Input autoFocus placeholder={t("Go to a project or run a command…")} className="h-full flex-1 bg-transparent text-label-16 text-gray-1000 outline-none placeholder:text-gray-700" />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(440px,60vh)] overflow-y-auto pb-2">
              <Command.Empty className="py-10 text-center text-label-14 text-gray-900">{t("No results.")}</Command.Empty>

              <Group heading={t("Projects")}>
                {projects.map((p) => (
                  <Item key={p.id} value={`project ${p.name} ${p.path}`} icon={<ProjectIcon project={p} />} onSelect={run(() => ui.navigate({ kind: "project", projectId: p.id }))}>
                    {p.name}
                    <span className="truncate font-mono text-[11px] text-gray-800">{p.path}</span>
                  </Item>
                ))}
              </Group>

              {live.length > 0 && (
                <Group heading={t("Running agents")}>
                  {live.map((s) => (
                    <Item
                      key={s.id}
                      value={`session ${s.title} ${projects.find((p) => p.id === s.projectId)?.name}`}
                      icon={<StatusDot status={s.status} className="mx-1" />}
                      onSelect={run(() => ui.openSession(s.id))}
                    >
                      <span className="truncate">{s.title}</span>
                      <span className="truncate text-label-13 text-gray-800">{projects.find((p) => p.id === s.projectId)?.name}</span>
                    </Item>
                  ))}
                </Group>
              )}

              <Group heading={t("Actions")}>
                {current && (
                  <Item icon={<Play />} onSelect={run(() => void quickStart(current))} value={`start agent ${current.name}`}>
                    {t("Start agent in {name}", { name: current.name })}
                  </Item>
                )}
                {activeSession && current?.git.isRepo && (
                  <Item icon={<FileDiff />} onSelect={run(() => ui.openDiff(activeSession.id))}>
                    {t("View changes")}
                  </Item>
                )}
                {activeSession && isLive(activeSession) && (
                  <Item
                    icon={<Square />}
                    onSelect={run(async () => {
                      if (
                        await ui.ask({
                          title: t("Stop “{title}”?", { title: activeSession.title }),
                          description: t("The agent gets Ctrl+C, then its process tree ends. Files are not touched."),
                          confirmLabel: t("Stop"),
                          danger: true,
                        })
                      )
                        void useWorkspace.getState().stopSession(activeSession.id).catch(err);
                    })}
                  >
                    {t("Stop “{title}”", { title: activeSession.title })}
                  </Item>
                )}
                <Item icon={<LayoutDashboard />} onSelect={run(() => ui.navigate({ kind: "dashboard" }))} value="dashboard hours worked stats">
                  {t("Dashboard")}
                </Item>
                <Item icon={<FolderPlus />} onSelect={run(addProjectFlow)}>
                  {t("Add project…")}
                </Item>
                <Item icon={<RefreshCw />} onSelect={run(() => void useWorkspace.getState().detectAgents().then(() => toast.success(t("Agents re-scanned"))).catch(err))}>
                  {t("Re-scan agents")}
                </Item>
                <Item icon={<Moon />} onSelect={run(() => ui.setTheme(ui.theme === "light" ? "dark" : "light"))}>
                  {t("Toggle light / dark")}
                </Item>
                <Item icon={<Settings />} onSelect={run(() => ui.navigate({ kind: "settings", section: "general" }))} shortcut={["Ctrl", ","]}>
                  {t("Settings")}
                </Item>
              </Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
