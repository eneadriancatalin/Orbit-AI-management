import { useState, type ReactNode } from "react";
import { Bot, GitBranch, Keyboard, RefreshCw, SlidersHorizontal, SquareTerminal } from "lucide-react";
import { toast } from "sonner";
import { useUI, type SettingsSection, type Theme } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { cn } from "@/lib/cn";
import { modKey } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge, Input, Kbd, Segmented, Toggle } from "@/components/ui/primitives";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { Menu, MenuCheckItem, MenuContent, MenuTrigger } from "@/components/ui/overlays";

const SECTIONS: { id: SettingsSection; label: string; icon: ReactNode }[] = [
  { id: "general", label: "General", icon: <SlidersHorizontal /> },
  { id: "agents", label: "Agents", icon: <Bot /> },
  { id: "terminal", label: "Terminal", icon: <SquareTerminal /> },
  { id: "git", label: "Git", icon: <GitBranch /> },
  { id: "shortcuts", label: "Keyboard Shortcuts", icon: <Keyboard /> },
];

/* Geist "settings card": title + description, body, footer with action. */
function SettingCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-lg bg-bg-100 shadow-border">
      <div className="p-5">
        <h3 className="text-heading-16">{title}</h3>
        {description && <p className="mt-1 text-copy-14 text-gray-900">{description}</p>}
        {children && <div className="mt-4">{children}</div>}
      </div>
      {footer && (
        <div className="flex items-center justify-between gap-4 border-t border-gray-a400 bg-bg-200 px-5 py-3 text-copy-13 text-gray-900">
          {footer}
        </div>
      )}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-2.5">
      <div>
        <div className="text-label-14">{label}</div>
        {hint && <div className="text-label-12 text-gray-900">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Select<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="secondary" className="min-w-[160px] justify-between" suffix={<span className="text-gray-700">▾</span>}>
          {options.find((o) => o.value === value)?.label}
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        {options.map((o) => (
          <MenuCheckItem key={o.value} checked={o.value === value} onSelect={() => onChange(o.value)}>{o.label}</MenuCheckItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

const savedInPhase2 = () => toast("Saved for this session", { description: "Persistent settings are stored in SQLite starting in Phase 2." });

function General() {
  const theme = useUI((s) => s.theme);
  const setTheme = useUI((s) => s.setTheme);
  const [startup, setStartup] = useState<"restore" | "dashboard">("restore");
  return (
    <>
      <SettingCard title="Appearance" description="ORBIT is designed dark-first. Light and system themes are fully supported.">
        <Segmented<Theme>
          value={theme}
          onChange={setTheme}
          options={[
            { value: "dark", label: "Dark" },
            { value: "light", label: "Light" },
            { value: "system", label: "System" },
          ]}
        />
      </SettingCard>
      <SettingCard title="Startup" description="What ORBIT shows when it launches." footer={<><span>Applies on next launch.</span><Button size="small" variant="primary" onClick={savedInPhase2}>Save</Button></>}>
        <Field label="On launch" hint="Restoring brings back the last route and selection.">
          <Select value={startup} onChange={setStartup} options={[{ value: "restore", label: "Restore last view" }, { value: "dashboard", label: "Open dashboard" }]} />
        </Field>
      </SettingCard>
      <SettingCard
        title="Default project directory"
        description="Where the Add Project dialog opens."
        footer={<><span>Must be an absolute path.</span><Button size="small" variant="primary" onClick={savedInPhase2}>Save</Button></>}
      >
        <Input defaultValue="D:/work" className="font-mono text-[13px]" wrapperClassName="max-w-md" />
      </SettingCard>
    </>
  );
}

function Agents() {
  const agents = useWorkspace((s) => s.agents);
  return (
    <>
      <SettingCard
        title="Installed agents"
        description="ORBIT looks for each CLI on your PATH and in common install locations. Capabilities differ per provider."
        footer={
          <>
            <span>Detection runs in the backend — Phase 3.</span>
            <Button size="small" prefix={<RefreshCw className="size-3.5" />} onClick={() => toast("Agent detection arrives in Phase 3")}>Re-scan</Button>
          </>
        }
      >
        <div className="-mx-5 border-t border-gray-a400">
          {agents.map((a) => (
            <div key={a.id} className="flex items-center gap-3 border-b border-gray-a400 px-5 py-3 last:border-b-0">
              <AgentIcon provider={a.provider} size={28} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-label-14 font-medium">
                  {a.name}
                  {a.version && <span className="font-mono text-[11px] font-normal text-gray-800">v{a.version}</span>}
                </div>
                <div className="truncate font-mono text-[12px] text-gray-900">{a.executablePath ?? "Not found on PATH"}</div>
              </div>
              <div className="hidden gap-1 md:flex">
                {a.capabilities.headless && <Badge>headless</Badge>}
                {a.capabilities.structuredOutput && <Badge>json</Badge>}
                {a.capabilities.resume && <Badge>resume</Badge>}
              </div>
              {a.installState === "installed" ? <Badge tone="green">Installed</Badge> : <Badge tone="amber">Missing</Badge>}
            </div>
          ))}
        </div>
      </SettingCard>
      <SettingCard
        title="Custom agents"
        description="Register any CLI-based coding agent. ORBIT validates the executable path and never runs commands from untrusted sources."
        footer={<><span>Arrives with the adapter architecture in Phase 3.</span><Button size="small" disabled>Add custom agent</Button></>}
      />
    </>
  );
}

function TerminalSettings() {
  const [cursor, setCursor] = useState<"block" | "bar" | "underline">("bar");
  const [blink, setBlink] = useState(true);
  return (
    <SettingCard title="Terminal" description="Applies to every session terminal." footer={<><span>Terminals arrive in Phase 4.</span><Button size="small" variant="primary" onClick={savedInPhase2}>Save</Button></>}>
      <Field label="Font family"><Input defaultValue="Geist Mono" wrapperClassName="w-[220px]" className="font-mono text-[13px]" /></Field>
      <Field label="Font size"><Input defaultValue="13" type="number" wrapperClassName="w-[90px]" /></Field>
      <Field label="Cursor style">
        <Segmented value={cursor} onChange={setCursor} options={[{ value: "block", label: "Block" }, { value: "bar", label: "Bar" }, { value: "underline", label: "Underline" }]} />
      </Field>
      <Field label="Cursor blink"><Toggle checked={blink} onChange={setBlink} /></Field>
      <Field label="Scrollback" hint="Lines kept in memory per terminal. Older output is paged from disk."><Input defaultValue="10000" type="number" wrapperClassName="w-[110px]" /></Field>
    </SettingCard>
  );
}

function GitSettings() {
  const [cleanup, setCleanup] = useState<"ask" | "never">("ask");
  const [prefix, setPrefix] = useState(true);
  return (
    <>
      <SettingCard title="Worktrees" description="Isolated worktrees let multiple agents work on one repository without conflicts." footer={<><span>Worktrees arrive in Phase 5.</span><Button size="small" variant="primary" onClick={savedInPhase2}>Save</Button></>}>
        <Field label="Worktree directory"><Input defaultValue="~/.orbit/worktrees" wrapperClassName="w-[260px]" className="font-mono text-[13px]" /></Field>
        <Field label="Prefix branches with orbit/" hint="e.g. orbit/session-manager"><Toggle checked={prefix} onChange={setPrefix} /></Field>
        <Field label="Cleanup after session" hint="ORBIT never deletes a worktree with uncommitted changes.">
          <Select value={cleanup} onChange={setCleanup} options={[{ value: "ask", label: "Ask every time" }, { value: "never", label: "Keep worktrees" }]} />
        </Field>
      </SettingCard>
    </>
  );
}

const SHORTCUTS: [string, string[]][] = [
  ["Command palette", [modKey, "K"]],
  ["New session", [modKey, "N"]],
  ["Toggle sidebar", [modKey, "B"]],
  ["Toggle inspector", [modKey, "I"]],
  ["Switch to grid / list", [modKey, "G"]],
  ["Focus session filter", ["/"]],
  ["Open settings", [modKey, ","]],
  ["Go to All Sessions", ["G", "A"]],
  ["Go to Waiting for Input", ["G", "W"]],
  ["Clear selection / close", ["Esc"]],
];

function Shortcuts() {
  return (
    <SettingCard title="Keyboard shortcuts" description="ORBIT is built to be driven from the keyboard.">
      <div className="-mx-5 border-t border-gray-a400">
        {SHORTCUTS.map(([label, keys]) => (
          <div key={label} className="flex h-11 items-center justify-between border-b border-gray-a400 px-5 text-label-14 last:border-b-0">
            {label}
            <span className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
          </div>
        ))}
      </div>
    </SettingCard>
  );
}

export function SettingsView({ section }: { section: SettingsSection }) {
  const navigate = useUI((s) => s.navigate);
  return (
    <div className="mx-auto flex w-full max-w-[1080px] gap-8 p-6">
      <nav className="sticky top-0 flex w-[200px] shrink-0 flex-col gap-0.5 self-start">
        <h1 className="mb-3 px-2 text-heading-24">Settings</h1>
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            onClick={() => navigate({ kind: "settings", section: s.id })}
            className={cn(
              "flex h-8 items-center gap-2 rounded-md px-2 text-label-14 [&_svg]:size-4",
              section === s.id ? "bg-gray-a200 text-gray-1000" : "text-gray-900 hover:bg-gray-a100 hover:text-gray-1000",
            )}
          >
            {s.icon}
            {s.label}
          </button>
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col gap-5 pt-12">
        {section === "general" && <General />}
        {section === "agents" && <Agents />}
        {section === "terminal" && <TerminalSettings />}
        {section === "git" && <GitSettings />}
        {section === "shortcuts" && <Shortcuts />}
      </div>
    </div>
  );
}
