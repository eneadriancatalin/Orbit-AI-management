import { Command } from "cmdk";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  FolderGit2,
  Hourglass,
  Keyboard,
  Layers,
  LayoutGrid,
  Moon,
  PanelLeft,
  PanelRight,
  Plus,
  Search,
  Settings,
  Square,
  FileDiff,
  Bot,
} from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { Kbd } from "@/components/ui/primitives";
import { StatusDot } from "@/components/ui/status";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { modKey } from "@/lib/format";

function Item({ icon, children, onSelect, shortcut, value }: { icon: ReactNode; children: ReactNode; onSelect: () => void; shortcut?: string[]; value?: string }) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex h-10 cursor-default items-center gap-3 rounded-md px-3 text-label-14 text-gray-1000 data-[selected=true]:bg-gray-a200 [&>svg]:size-4 [&>svg]:text-gray-900"
    >
      {icon}
      <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{children}</span>
      {shortcut && <span className="flex gap-1">{shortcut.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>}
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
  const open = useUI((s) => s.paletteOpen);
  const setOpen = useUI((s) => s.setPaletteOpen);
  const ui = useUI();
  const { sessions, projects, agents } = useWorkspace();
  const selected = sessions.find((s) => s.id === ui.selectedSessionId);

  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const pending = (what: string, phase: number) => toast(`${what} arrives in Phase ${phase}`);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/40" />
        <DialogPrimitive.Content className="fixed left-1/2 top-[14vh] z-50 w-[640px] max-w-[calc(100vw-32px)] -translate-x-1/2 animate-pop-in overflow-hidden rounded-xl bg-bg-100 shadow-modal outline-none">
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Search sessions, projects and commands</DialogPrimitive.Description>
          <Command loop className="flex flex-col">
            <div className="flex h-14 items-center gap-3 border-b border-gray-a400 px-4">
              <Search className="size-4 text-gray-900" />
              <Command.Input
                autoFocus
                placeholder="Type a command or search…"
                className="h-full flex-1 bg-transparent text-label-16 text-gray-1000 outline-none placeholder:text-gray-700"
              />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(440px,60vh)] overflow-y-auto pb-2">
              <Command.Empty className="py-10 text-center text-label-14 text-gray-900">No results.</Command.Empty>

              <Group heading="Actions">
                <Item icon={<Plus />} onSelect={run(() => ui.openNewSession())} shortcut={[modKey, "N"]}>New session…</Item>
                {selected && (
                  <>
                    <Item icon={<Square />} onSelect={run(() => pending("Stopping sessions", 4))}>Stop “{selected.title}”</Item>
                    <Item icon={<FileDiff />} onSelect={run(() => pending("The diff viewer", 5))}>Open Git changes for “{selected.title}”</Item>
                  </>
                )}
                <Item icon={<LayoutGrid />} onSelect={run(() => ui.setViewMode(ui.viewMode === "grid" ? "list" : "grid"))} shortcut={[modKey, "G"]}>
                  Switch to {ui.viewMode === "grid" ? "list" : "grid"} view
                </Item>
                <Item icon={<PanelLeft />} onSelect={run(ui.toggleSidebar)} shortcut={[modKey, "B"]}>Toggle sidebar</Item>
                <Item icon={<PanelRight />} onSelect={run(() => ui.toggleInspector())} shortcut={[modKey, "I"]}>Toggle inspector</Item>
                <Item icon={<Moon />} onSelect={run(() => ui.setTheme(ui.theme === "light" ? "dark" : "light"))}>Toggle theme</Item>
              </Group>

              <Group heading="Navigate">
                <Item icon={<Layers />} onSelect={run(() => ui.navigate({ kind: "sessions", filter: "all" }))}>All Sessions</Item>
                <Item icon={<CircleDot />} onSelect={run(() => ui.navigate({ kind: "sessions", filter: "active" }))}>Active Sessions</Item>
                <Item icon={<Hourglass />} onSelect={run(() => ui.navigate({ kind: "sessions", filter: "waiting" }))}>Waiting for Input</Item>
                <Item icon={<CheckCircle2 />} onSelect={run(() => ui.navigate({ kind: "sessions", filter: "completed" }))}>Completed</Item>
                <Item icon={<AlertTriangle />} onSelect={run(() => ui.navigate({ kind: "sessions", filter: "failed" }))}>Failed</Item>
                <Item icon={<Activity />} onSelect={run(() => ui.navigate({ kind: "activity" }))}>Activity</Item>
                <Item icon={<Settings />} onSelect={run(() => ui.navigate({ kind: "settings", section: "general" }))} shortcut={[modKey, ","]}>Settings</Item>
                <Item icon={<Bot />} onSelect={run(() => ui.navigate({ kind: "settings", section: "agents" }))}>Agent settings</Item>
                <Item icon={<Keyboard />} onSelect={run(() => ui.navigate({ kind: "settings", section: "shortcuts" }))}>Keyboard shortcuts</Item>
              </Group>

              <Group heading="Sessions">
                {sessions.map((s) => {
                  const a = agents.find((x) => x.id === s.agentId);
                  const p = projects.find((x) => x.id === s.projectId);
                  return (
                    <Item
                      key={s.id}
                      value={`session ${s.title} ${p?.name} ${a?.name} ${s.gitBranch ?? ""} ${s.id}`}
                      icon={<StatusDot status={s.status} className="mx-1" />}
                      onSelect={run(() => {
                        ui.navigate({ kind: "sessions", filter: "all" });
                        ui.selectSession(s.id);
                      })}
                    >
                      {a && <AgentIcon provider={a.provider} size={16} />}
                      <span className="truncate">{s.title}</span>
                      <span className="truncate text-label-13 text-gray-800">{p?.name}</span>
                    </Item>
                  );
                })}
              </Group>

              <Group heading="Projects">
                {projects.map((p) => (
                  <Item key={p.id} value={`project ${p.name} ${p.path}`} icon={<FolderGit2 />} onSelect={run(() => ui.navigate({ kind: "project", projectId: p.id }))}>
                    {p.name}
                    <span className="truncate font-mono text-[11px] text-gray-800">{p.path}</span>
                  </Item>
                ))}
              </Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
