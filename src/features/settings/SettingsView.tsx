import { useEffect, useState, type ReactNode } from "react";
import {
  Bot,
  ExternalLink,
  FileCode2,
  FolderOpen,
  FolderTree,
  GitBranch,
  Keyboard,
  MousePointerClick,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
  SquareTerminal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useUI, type SettingsSection, type Theme } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { useSettings, type OrbitSettings } from "@/store/settings";
import { api, pickFile, pickFolder, runtime, type RemoteInfo, type ShellIntegration } from "@/services/backend";
import { refreshTerminals } from "@/features/terminal/registry";
import { cn } from "@/lib/cn";
import { modKey } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge, Input, Kbd, Segmented, Toggle } from "@/components/ui/primitives";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { Menu, MenuCheckItem, MenuContent, MenuTrigger } from "@/components/ui/overlays";
import { installLabel, type Agent } from "@/types/domain";
import { tr, useT } from "@/lib/i18n";

const SECTIONS: { id: SettingsSection; label: string; icon: ReactNode }[] = [
  { id: "general", label: "General", icon: <SlidersHorizontal /> },
  { id: "agents", label: "Agents", icon: <Bot /> },
  { id: "terminal", label: "Terminal", icon: <SquareTerminal /> },
  { id: "git", label: "Git", icon: <GitBranch /> },
  { id: "phone", label: "Phone", icon: <Smartphone /> },
  { id: "shortcuts", label: "Keyboard Shortcuts", icon: <Keyboard /> },
];

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const fail = (e: unknown) => toast.error(errMsg(e));

/* Geist "settings card": title + description, body, footer with action. */
function SettingCard({ title, description, children, footer }: { title: string; description?: ReactNode; children?: ReactNode; footer?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg bg-bg-100 shadow-border">
      <div className="p-5">
        <h3 className="text-heading-16">{title}</h3>
        {description && <p className="mt-1 text-copy-14 text-gray-900">{description}</p>}
        {children && <div className="mt-4">{children}</div>}
      </div>
      {footer && <div className="flex items-center justify-between gap-4 border-t border-gray-a400 bg-bg-200 px-5 py-3 text-copy-13 text-gray-900">{footer}</div>}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-2.5">
      <div className="min-w-0">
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
          <MenuCheckItem key={o.value} checked={o.value === value} onSelect={() => onChange(o.value)}>
            {o.label}
          </MenuCheckItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

/** Persist one setting, with a toast on failure. Terminal keys repaint terminals. */
function useSave() {
  const set = useSettings((s) => s.set);
  return async <K extends keyof OrbitSettings>(key: K, value: OrbitSettings[K], quiet = true) => {
    try {
      await set(key, value);
      if (key.startsWith("terminal.")) refreshTerminals();
      if (!quiet) toast.success(tr("Saved"));
    } catch (e) {
      fail(e);
    }
  };
}

/* ---------------------------------------------------------------- General */

function ExplorerIntegration() {
  const [state, setState] = useState<ShellIntegration | null>(null);
  const [busy, setBusy] = useState(false);
  const t = useT();
  useEffect(() => {
    api.shellIntegration().then(setState).catch(() => setState(null));
  }, []);
  const toggle = async (enabled: boolean) => {
    setBusy(true);
    try {
      setState(await api.setShellIntegration(enabled));
      toast.success(enabled ? tr("“Open in ORBIT” added to Explorer") : tr("“Open in ORBIT” removed from Explorer"), {
        description: enabled ? tr("Right-click any folder (on Windows 11: Show more options).") : undefined,
      });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const supported = runtime.isDesktop && !!state?.supported;
  const [addsBefore, addsAfter] = t("Adds {item} when you right-click a folder, or the empty space inside one. The folder is added as a project (if it isn’t already) and opened in ORBIT.").split("{item}");
  return (
    <SettingCard
      title={t("Explorer integration")}
      description={
        <>
          {addsBefore}<span className="font-medium text-gray-1000">{t("Open in ORBIT")}</span>{addsAfter}
        </>
      }
      footer={
        <>
          <span className="flex items-center gap-1.5">
            <MousePointerClick className="size-3.5" />
            {t("Per-user, no admin rights. On Windows 11 it appears under “Show more options”.")}
          </span>
        </>
      }
    >
      <Field
        label={t("Show “Open in ORBIT” in the folder context menu")}
        hint={
          !supported
            ? t("Available in the Windows desktop app.")
            : state?.stale
              ? <span className="text-amber-900">{t("Registered for a different ORBIT location. Turn off and on again to update it.")}</span>
              : state?.enabled
                ? <span className="font-mono text-[11px]">{state.executable}</span>
                : t("Off")
        }
      >
        <Toggle checked={!!state?.enabled} disabled={!supported || busy} onChange={(v) => void toggle(v)} />
      </Field>
    </SettingCard>
  );
}

function General() {
  const theme = useUI((s) => s.theme);
  const setTheme = useUI((s) => s.setTheme);
  const values = useSettings((s) => s.values);
  const save = useSave();
  const t = useT();
  const [dir, setDir] = useState(values["general.defaultProjectDir"]);
  useEffect(() => setDir(values["general.defaultProjectDir"]), [values]);
  return (
    <>
      <SettingCard title={t("Appearance")} description={t("ORBIT is designed dark-first. Light and system themes are fully supported.")}>
        <div className="flex flex-col gap-4">
          <Field label={t("Theme")}>
            <Segmented<Theme>
              value={theme}
              onChange={setTheme}
              options={[
                { value: "dark", label: t("Dark") },
                { value: "light", label: t("Light") },
                { value: "system", label: t("System") },
              ]}
            />
          </Field>
          <Field label={t("Language")}>
            <Segmented<OrbitSettings["general.language"]>
              value={values["general.language"]}
              onChange={(v) => void save("general.language", v)}
              options={[
                { value: "ro", label: "Română" },
                { value: "en", label: "English" },
              ]}
            />
          </Field>
        </div>
      </SettingCard>
      <SettingCard
        title={t("Default project directory")}
        description={t("Where the Add Project folder picker opens.")}
        footer={
          <>
            <span>{t("Leave empty to use the system default.")}</span>
            <Button size="small" variant="primary" disabled={dir === values["general.defaultProjectDir"]} onClick={() => void save("general.defaultProjectDir", dir.trim(), false)}>
              {t("Save")}
            </Button>
          </>
        }
      >
        <div className="flex max-w-xl gap-2">
          <Input value={dir} onChange={(e) => setDir(e.target.value)} placeholder={t("e.g. D:\\Projects")} className="font-mono text-[13px]" wrapperClassName="flex-1" />
          <Button
            variant="secondary"
            prefix={<FolderOpen className="size-4" />}
            onClick={() =>
              void pickFolder(dir || undefined)
                .then((p) => p && setDir(p))
                .catch(fail)
            }
          >
            {t("Browse…")}
          </Button>
        </div>
      </SettingCard>
      <SettingCard title={t("Notifications")} description={t("When ORBIT is in the background (or you're on another project) and an agent needs you or finishes.")}>
        <div className="flex flex-col gap-4">
          <Field label={t("Windows notification")} hint={t("Clicking ORBIT right after a notification opens that session.")}>
            <Toggle checked={values["notify.desktop"]} onChange={(v) => void save("notify.desktop", v)} />
          </Field>
          <Field label={t("Sound")} hint={t("A short chime: two notes when an agent waits for you, one when it finishes.")}>
            <Toggle checked={values["notify.sound"]} onChange={(v) => void save("notify.sound", v)} />
          </Field>
        </div>
      </SettingCard>
      <ExplorerIntegration />
    </>
  );
}

/* ----------------------------------------------------------------- Agents */

function AgentEditor({ agent }: { agent: Agent }) {
  const setAgents = useWorkspace((s) => s.setAgents);
  const ask = useUI((s) => s.ask);
  const [path, setPath] = useState(agent.configuration.customPath ?? "");
  const [model, setModel] = useState(agent.configuration.defaultModel ?? "");
  const [args, setArgs] = useState(agent.configuration.extraArgs.join(" "));
  const [busy, setBusy] = useState(false);
  const t = useT();
  const dirty =
    path !== (agent.configuration.customPath ?? "") || model !== (agent.configuration.defaultModel ?? "") || args !== agent.configuration.extraArgs.join(" ");

  const saveCfg = async () => {
    setBusy(true);
    try {
      const next = await api.configureAgent(agent.id, {
        customPath: path.trim() || null,
        defaultModel: model.trim() || null,
        extraArgs: args.split(/\s+/).filter(Boolean),
      });
      setAgents(next);
      const updated = next.find((a) => a.id === agent.id);
      if (updated?.installState === "installed") toast.success(tr("{name} saved", { name: agent.name }), { description: updated.version ? tr("Detected v{version}", { version: updated.version }) : undefined });
      else toast.warning(tr("{name} saved, but not detected", { name: agent.name }), { description: updated?.detectionError ?? undefined });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 grid gap-2 rounded-md bg-bg-200 p-3 shadow-border">
      <div className="grid grid-cols-[110px_1fr] items-center gap-2">
        <span className="text-label-13 text-gray-900">{t("Executable")}</span>
        <div className="flex gap-2">
          <Input value={path} onChange={(e) => setPath(e.target.value)} placeholder={agent.executablePath ?? t("Auto-detect from PATH")} className="font-mono text-[12px]" wrapperClassName="flex-1" />
          <Button
            variant="secondary"
            size="small"
            prefix={<FileCode2 className="size-3.5" />}
            onClick={() =>
              void pickFile(t("Choose the {name} executable", { name: agent.name }))
                .then((p) => p && setPath(p))
                .catch(fail)
            }
          >
            {t("Browse…")}
          </Button>
        </div>
        {agent.capabilities.modelSelection && (
          <>
            <span className="text-label-13 text-gray-900">{t("Default model")}</span>
            <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={t("Agent default")} className="font-mono text-[12px]" />
          </>
        )}
        <span className="text-label-13 text-gray-900">{t("Extra arguments")}</span>
        <Input value={args} onChange={(e) => setArgs(e.target.value)} placeholder={t("e.g. --verbose")} className="font-mono text-[12px]" />
      </div>
      <div className="flex items-center justify-between pt-1">
        <span className="text-label-12 text-gray-800">{t("Paths are validated; arguments are passed as separate tokens, never through a shell.")}</span>
        <div className="flex gap-2">
          {!agent.builtin && (
            <Button
              size="small"
              variant="secondary"
              prefix={<Trash2 className="size-3.5" />}
              onClick={async () => {
                if (!(await ask({ title: t("Remove {name}?", { name: agent.name }), description: t("ORBIT forgets this custom agent. Existing session history is kept."), confirmLabel: t("Remove agent"), danger: true }))) return;
                try {
                  setAgents(await api.removeCustomAgent(agent.id));
                } catch (e) {
                  fail(e);
                }
              }}
            >
              {t("Remove")}
            </Button>
          )}
          <Button size="small" variant="primary" disabled={!dirty} loading={busy} onClick={() => void saveCfg()}>
            {t("Save")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function AddCustomAgent() {
  const setAgents = useWorkspace((s) => s.setAgents);
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [args, setArgs] = useState("");
  const [busy, setBusy] = useState(false);
  const t = useT();
  const add = async () => {
    setBusy(true);
    try {
      setAgents(await api.addCustomAgent(name.trim(), path.trim(), args.split(/\s+/).filter(Boolean)));
      toast.success(tr("{name} added", { name: name.trim() }));
      setName("");
      setPath("");
      setArgs("");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingCard
      title={t("Custom agents")}
      description={t("Register any CLI-based coding agent. ORBIT validates the executable (absolute path to an .exe, .cmd or .bat) and runs it directly in a terminal, without a shell.")}
      footer={
        <>
          <span>{t("Custom agents run interactively; ORBIT can’t resume their conversations.")}</span>
          <Button size="small" variant="primary" prefix={<Plus className="size-3.5" />} disabled={!runtime.isDesktop || !name.trim() || !path.trim()} loading={busy} onClick={() => void add()}>
            {t("Add agent")}
          </Button>
        </>
      }
    >
      <div className="grid max-w-2xl grid-cols-[110px_1fr] items-center gap-2">
        <span className="text-label-13 text-gray-900">{t("Name")}</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. Aider")} />
        <span className="text-label-13 text-gray-900">{t("Executable")}</span>
        <div className="flex gap-2">
          <Input value={path} onChange={(e) => setPath(e.target.value)} placeholder="C:\…\agent.exe" className="font-mono text-[12px]" wrapperClassName="flex-1" />
          <Button
            variant="secondary"
            prefix={<FileCode2 className="size-4" />}
            onClick={() =>
              void pickFile(t("Choose the agent executable"))
                .then((p) => p && setPath(p))
                .catch(fail)
            }
          >
            {t("Browse…")}
          </Button>
        </div>
        <span className="text-label-13 text-gray-900">{t("Arguments")}</span>
        <Input value={args} onChange={(e) => setArgs(e.target.value)} placeholder={t("optional")} className="font-mono text-[12px]" />
      </div>
    </SettingCard>
  );
}

function Agents() {
  const agents = useWorkspace((s) => s.agents);
  const detecting = useWorkspace((s) => s.agentsDetecting);
  const detectAgents = useWorkspace((s) => s.detectAgents);
  const [editing, setEditing] = useState<string | null>(null);
  const t = useT();
  return (
    <>
      <SettingCard
        title={t("Agents")}
        description={t("ORBIT looks for each CLI on your PATH and in common install locations, then asks it for its version. Capabilities differ per provider.")}
        footer={
          <>
            <span>{t("{n} of {total} detected", { n: agents.filter((a) => a.installState === "installed").length, total: agents.length })}</span>
            <Button
              size="small"
              prefix={<RefreshCw className={cn("size-3.5", detecting && "animate-spin")} />}
              disabled={detecting || !runtime.isDesktop}
              onClick={() =>
                void detectAgents()
                  .then(() => toast.success(tr("Agents re-scanned")))
                  .catch(fail)
              }
            >
              {detecting ? t("Scanning…") : t("Re-scan")}
            </Button>
          </>
        }
      >
        <div className="-mx-5 border-t border-gray-a400">
          {agents.map((a) => (
            <div key={a.id} className="border-b border-gray-a400 px-5 py-3 last:border-b-0">
              <div className="flex items-start gap-3">
                <AgentIcon provider={a.provider} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label-14 font-medium">
                    {a.name}
                    {a.version && <span className="font-mono text-[11px] font-normal text-gray-800">v{a.version}</span>}
                    {!a.builtin && <Badge>{t("custom")}</Badge>}
                    {a.installState === "installed" ? <Badge tone="green">{t("Installed")}</Badge> : <Badge tone="amber">{t(installLabel(a.installState))}</Badge>}
                  </div>
                  {a.installState === "installed" ? (
                    <div className="mt-0.5 truncate font-mono text-[12px] text-gray-900" title={a.executablePath ?? undefined}>{a.executablePath}</div>
                  ) : (
                    <div className="mt-0.5 break-words text-label-12 text-gray-900">
                      {a.detectionError ?? t("Not found on PATH.")} {a.installState === "broken" ? t("Fix:") : t("Install:")}{" "}
                      <code className="selectable font-mono text-[11px] text-gray-1000">{a.installHint}</code>
                    </div>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {a.capabilities.resume && <Badge>{t("resume")}</Badge>}
                    {a.capabilities.continueLast && <Badge>{t("continue")}</Badge>}
                    {a.capabilities.headless && <Badge>{t("headless")}</Badge>}
                    {a.capabilities.modelSelection && <Badge>{t("models")}</Badge>}
                  </div>
                </div>
                {a.docsUrl && (
                  <a href={a.docsUrl} target="_blank" rel="noreferrer" className="mt-1 text-gray-800 hover:text-gray-1000" title={t("Documentation")}>
                    <ExternalLink className="size-4" />
                  </a>
                )}
                <Button size="small" variant="tertiary" onClick={() => setEditing(editing === a.id ? null : a.id)}>
                  {editing === a.id ? t("Close") : t("Configure")}
                </Button>
              </div>
              {editing === a.id && <AgentEditor agent={a} />}
            </div>
          ))}
        </div>
      </SettingCard>
      <AddCustomAgent />
    </>
  );
}

/* --------------------------------------------------------------- Terminal */

function NumberField({ value, min, max, onCommit, width }: { value: number; min: number; max: number; onCommit: (n: number) => void; width: string }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < min || n > max) {
      toast.error(tr("Enter a number between {min} and {max}.", { min, max }));
      setV(String(value));
      return;
    }
    if (n !== value) onCommit(n);
  };
  return <Input value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} type="number" wrapperClassName={width} />;
}

function TerminalSettings() {
  const values = useSettings((s) => s.values);
  const save = useSave();
  const t = useT();
  const [font, setFont] = useState(values["terminal.fontFamily"]);
  useEffect(() => setFont(values["terminal.fontFamily"]), [values]);
  return (
    <SettingCard title={t("Terminal")} description={t("Applies to every session terminal immediately.")} footer={<span>{t("Saved automatically.")}</span>}>
      <Field label={t("Font family")} hint={t("Falls back to Geist Mono, then Consolas.")}>
        <Input
          value={font}
          onChange={(e) => setFont(e.target.value)}
          onBlur={() => font.trim() && font !== values["terminal.fontFamily"] && void save("terminal.fontFamily", font.trim())}
          wrapperClassName="w-[240px]"
          className="font-mono text-[13px]"
        />
      </Field>
      <Field label={t("Font size")}>
        <NumberField value={values["terminal.fontSize"]} min={9} max={28} width="w-[90px]" onCommit={(n) => void save("terminal.fontSize", n)} />
      </Field>
      <Field label={t("Cursor style")}>
        <Segmented
          value={values["terminal.cursorStyle"]}
          onChange={(v) => void save("terminal.cursorStyle", v)}
          options={[
            { value: "block", label: t("Block") },
            { value: "bar", label: t("Bar") },
            { value: "underline", label: t("Underline") },
          ]}
        />
      </Field>
      <Field label={t("Cursor blink")}>
        <Toggle checked={values["terminal.cursorBlink"]} onChange={(v) => void save("terminal.cursorBlink", v)} />
      </Field>
      <Field label={t("Scrollback")} hint={t("Lines kept per terminal. ORBIT also saves the last 4 MB of output per session.")}>
        <NumberField value={values["terminal.scrollback"]} min={1000} max={100000} width="w-[110px]" onCommit={(n) => void save("terminal.scrollback", n)} />
      </Field>
    </SettingCard>
  );
}

/* -------------------------------------------------------------------- Git */

function WorktreeList() {
  const worktrees = useWorkspace((s) => s.worktrees);
  const projects = useWorkspace((s) => s.projects);
  const refresh = useWorkspace((s) => s.refreshWorktrees);
  const ask = useUI((s) => s.ask);
  const t = useT();
  useEffect(() => {
    void refresh().catch(() => {});
  }, [refresh]);

  const remove = async (path: string, dirty: boolean) => {
    if (dirty) {
      const first = await ask({
        title: t("This worktree has uncommitted changes"),
        description: t("Removing it permanently deletes those changes. Commit or copy anything you want to keep first. The branch itself is kept."),
        confirmLabel: t("Continue"),
        danger: true,
      });
      if (!first) return;
      const second = await ask({ title: t("Delete uncommitted changes?"), description: path, confirmLabel: t("Delete worktree and changes"), danger: true });
      if (!second) return;
    } else if (!(await ask({ title: t("Remove worktree?"), description: `${path}\n\n${t("The folder is removed; the branch is kept.")}`, confirmLabel: t("Remove worktree"), danger: true }))) return;
    try {
      await api.removeWorktree(path, dirty);
      await refresh();
      toast.success(tr("Worktree removed"));
    } catch (e) {
      fail(e);
    }
  };

  return (
    <SettingCard title={t("Session worktrees")} description={t("Worktrees ORBIT created for sessions. Nothing is removed automatically.")}>
      {worktrees.length === 0 ? (
        <div className="rounded-md bg-bg-200 px-4 py-6 text-center text-copy-13 text-gray-900 shadow-border">{t("No worktrees yet. Enable “Isolated Git worktree” when starting a session.")}</div>
      ) : (
        <div className="-mx-5 border-t border-gray-a400">
          {worktrees.map((w) => (
            <div key={w.id} className="flex items-center gap-3 border-b border-gray-a400 px-5 py-2.5 last:border-b-0">
              <FolderTree className="size-4 shrink-0 text-gray-800" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-label-13">
                  <span className="font-mono">{w.branch}</span>
                  <span className="text-gray-800">· {projects.find((p) => p.id === w.projectId)?.name ?? t("unknown project")}</span>
                </div>
                <div className="truncate font-mono text-[11px] text-gray-900">{w.path}</div>
              </div>
              {!w.exists ? <Badge>{t("missing")}</Badge> : w.dirty ? <Badge tone="amber">{t("uncommitted")}</Badge> : <Badge tone="green">{t("clean")}</Badge>}
              <Button size="small" variant="tertiary" disabled={!w.exists} onClick={() => void api.openFolder({ sessionId: w.sessionId ?? undefined }).catch(fail)}>
                {t("Open")}
              </Button>
              <Button size="small" variant="secondary" prefix={<Trash2 className="size-3.5" />} onClick={() => void remove(w.path, w.dirty)}>
                {t("Remove")}
              </Button>
            </div>
          ))}
        </div>
      )}
    </SettingCard>
  );
}

function GitSettings() {
  const values = useSettings((s) => s.values);
  const save = useSave();
  const t = useT();
  const [dir, setDir] = useState(values["git.worktreeDir"]);
  useEffect(() => setDir(values["git.worktreeDir"]), [values]);
  return (
    <>
      <SettingCard
        title={t("Worktrees")}
        description={t("Isolated worktrees let several agents work on one repository without touching your checkout.")}
        footer={
          <>
            <span>{t("ORBIT never merges, deletes or overwrites anything without asking.")}</span>
            <Button size="small" variant="primary" disabled={dir === values["git.worktreeDir"]} onClick={() => void save("git.worktreeDir", dir.trim(), false)}>
              {t("Save")}
            </Button>
          </>
        }
      >
        <Field label={t("Worktree directory")} hint={t("Empty = ~/.orbit/worktrees")}>
          <div className="flex gap-2">
            <Input value={dir} onChange={(e) => setDir(e.target.value)} placeholder="~/.orbit/worktrees" wrapperClassName="w-[280px]" className="font-mono text-[13px]" />
            <Button variant="secondary" onClick={() => void pickFolder(dir || undefined).then((p) => p && setDir(p)).catch(fail)}>
              {t("Browse…")}
            </Button>
          </div>
        </Field>
        <Field label={t("Prefix branches with orbit/")} hint={t("e.g. orbit/fix-flaky-tests")}>
          <Toggle checked={values["git.branchPrefix"]} onChange={(v) => void save("git.branchPrefix", v)} />
        </Field>
        <Field label={t("Cleanup after session")} hint={t("A worktree with uncommitted changes is never removed without a second confirmation.")}>
          <Select
            value={values["git.cleanup"]}
            onChange={(v) => void save("git.cleanup", v)}
            options={[
              { value: "ask", label: t("Ask every time") },
              { value: "never", label: t("Keep worktrees") },
            ]}
          />
        </Field>
      </SettingCard>
      <WorktreeList />
    </>
  );
}

/* -------------------------------------------------------------- Shortcuts */

const SHORTCUTS: [string, string[]][] = [
  ["Switch to project 1…9", [modKey, "1…9"]],
  ["New agent in the current project", [modKey, "N"]],
  ["Next / previous agent tab", [modKey, "Tab"]],
  ["Go to a project / run a command", [modKey, "K"]],
  ["Search in terminal", [modKey, "F"]],
  ["Settings", [modKey, ","]],
  ["Show shortcuts", ["?"]],
];

/* ------------------------------------------------------------------ Phone */

function PhoneSettings() {
  const t = useT();
  const [info, setInfo] = useState<RemoteInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.remoteInfo().then(setInfo).catch(fail);
  useEffect(() => {
    void load();
  }, []);
  const run = async (f: () => Promise<RemoteInfo>) => {
    setBusy(true);
    try {
      setInfo(await f());
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  if (!runtime.isDesktop) return null;
  if (!info) return null;
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => toast.success(t("Copied")));
  return (
    <>
      <SettingCard
        title={t("Phone access")}
        description={t("See your agents and write to them from your phone. The agents keep running on this PC; the phone reaches it through Tailscale, a free private network between your devices.")}
        footer={info.enabled && info.running ? <span>{t("Anyone with your unlocked phone can type into your agents. A new key unpairs every phone.")}</span> : undefined}
      >
        <Field label={t("Allow phone access")} hint={t("Only devices on your Tailscale network, and only with the pairing key.")}>
          <Toggle checked={info.enabled} disabled={busy} onChange={(v) => void run(() => api.remoteSetEnabled(v))} />
        </Field>
        {info.error && <p className="mt-2 text-copy-13 text-red-900">{info.error}</p>}
        {info.enabled && info.running && !info.tailscaleIp && (
          <div className="mt-3 rounded-md bg-amber-700/10 p-4 text-copy-14 text-gray-1000 shadow-[inset_0_0_0_1px_var(--ds-amber-700)]">
            <p className="font-medium">{t("Tailscale isn't running on this PC.")}</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-gray-900">
              <li>{t("Install Tailscale on this PC and on your phone (tailscale.com/download).")}</li>
              <li>{t("Sign in with the same account on both.")}</li>
              <li>{t("Come back here: the QR code appears.")}</li>
            </ol>
            <div className="mt-3 flex gap-2">
              <Button size="small" variant="secondary" prefix={<RefreshCw className="size-3.5" />} onClick={() => void load()}>
                {t("Check again")}
              </Button>
              <Button size="small" variant="secondary" prefix={<ExternalLink className="size-3.5" />} onClick={() => void api.openUrl("https://tailscale.com/download")}>
                tailscale.com
              </Button>
            </div>
          </div>
        )}
        {info.pairUrl && info.qr && (
          <div className="mt-3 flex flex-wrap items-start gap-6">
            <div className="size-[220px] shrink-0 overflow-hidden rounded-lg bg-white [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: info.qr }} />
            <div className="min-w-0 flex-1 text-copy-14">
              <ol className="list-decimal space-y-2 pl-5 text-gray-900">
                <li>{t("Turn on Tailscale on your phone.")}</li>
                <li>{t("Scan the code with the phone camera and open the link.")}</li>
                <li>{t("In the browser menu choose “Add to Home screen”: ORBIT opens like an app.")}</li>
              </ol>
              <div className="mt-4 flex items-center gap-2">
                <code className="selectable truncate rounded-md bg-bg-200 px-2 py-1 font-mono text-[13px] text-gray-1000 shadow-border">{`http://${info.tailscaleIp}:${info.port}`}</code>
              </div>
              <div className="mt-4 flex gap-2">
                <Button size="small" variant="secondary" prefix={<RefreshCw className="size-3.5" />} disabled={busy} onClick={() => void run(api.remoteResetKey)}>
                  {t("New key")}
                </Button>
              </div>
              <p className="mt-3 text-label-12 text-gray-800">{t("If Windows asks whether ORBIT may use the network, allow it (private networks are enough).")}</p>
            </div>
          </div>
        )}
      </SettingCard>
      <SettingCard
        title={t("Notifications on the phone")}
        description={t("When an agent waits for you or is done and ORBIT isn't in front, your phone gets a notification too, through the free ntfy app. Tapping it opens the session.")}
        footer={info.ntfyTopic ? <span>{t("The text passes through ntfy.sh. The topic is secret: only someone who knows it can read it.")}</span> : undefined}
      >
        <Field label={t("Send notifications to the phone")}>
          <Toggle checked={!!info.ntfyTopic} disabled={busy} onChange={(v) => void run(() => api.remoteSetNtfy(v))} />
        </Field>
        {info.ntfyTopic && (
          <div className="mt-3 text-copy-14">
            <ol className="list-decimal space-y-2 pl-5 text-gray-900">
              <li>{t("Install the ntfy app on your phone (Google Play or App Store).")}</li>
              <li>
                {t("Tap + and subscribe to this topic:")}{" "}
                <button onClick={() => copy(info.ntfyTopic)} className="selectable rounded-md bg-bg-200 px-2 py-0.5 font-mono text-[13px] text-gray-1000 shadow-border hover:bg-gray-a200">
                  {info.ntfyTopic}
                </button>
              </li>
            </ol>
            <Button
              className="mt-4"
              size="small"
              variant="secondary"
              onClick={() =>
                void api
                  .remoteNotify("ORBIT", t("Phone notifications work."))
                  .then(() => toast.success(t("Test notification sent")))
                  .catch(fail)
              }
            >
              {t("Send a test notification")}
            </Button>
          </div>
        )}
      </SettingCard>
    </>
  );
}

function Shortcuts() {
  const t = useT();
  return (
    <SettingCard title={t("Keyboard shortcuts")} description={t("ORBIT is built to be driven from the keyboard.")}>
      <div className="-mx-5 border-t border-gray-a400">
        {SHORTCUTS.map(([label, keys]) => (
          <div key={label} className="flex h-11 items-center justify-between border-b border-gray-a400 px-5 text-label-14 last:border-b-0">
            {t(label)}
            <span className="flex gap-1">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </SettingCard>
  );
}

export function SettingsView({ section }: { section: SettingsSection }) {
  const navigate = useUI((s) => s.navigate);
  const t = useT();
  return (
    <div className="mx-auto flex w-full max-w-[1080px] gap-8 p-6">
      <nav className="sticky top-0 flex w-[200px] shrink-0 flex-col gap-0.5 self-start">
        <h1 className="mb-3 px-2 text-heading-24">{t("Settings")}</h1>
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
            {t(s.label)}
          </button>
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col gap-5 pt-12">
        {section === "general" && <General />}
        {section === "agents" && <Agents />}
        {section === "terminal" && <TerminalSettings />}
        {section === "git" && <GitSettings />}
        {section === "phone" && <PhoneSettings />}
        {section === "shortcuts" && <Shortcuts />}
      </div>
    </div>
  );
}
