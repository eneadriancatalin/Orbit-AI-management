import { useEffect, useState, type ReactNode } from "react";
import { Check, FolderGit2, FolderPlus, GitBranch, Info, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { useUI } from "@/store/ui";
import { defaultTermSize, useWorkspace } from "@/store/workspace";
import { useSettings } from "@/store/settings";
import { api } from "@/services/backend";
import { cn } from "@/lib/cn";
import { modKey } from "@/lib/format";
import { useT, tr } from "@/lib/i18n";
import { Dialog, Menu, MenuCheckItem, MenuContent, MenuLabel, MenuTrigger } from "@/components/ui/overlays";
import { Button } from "@/components/ui/button";
import { Input, Kbd, Textarea, Toggle } from "@/components/ui/primitives";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { installLabel } from "@/types/domain";

function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between text-label-13 font-medium text-gray-900">
      {children}
      {hint && <span className="text-label-12 font-normal text-gray-700">{hint}</span>}
    </div>
  );
}

function slug(s: string) {
  return (s || "session").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "session";
}

export function NewSessionDialog() {
  const open = useUI((s) => s.newSessionOpen);
  const defaults = useUI((s) => s.newSessionDefaults);
  const close = useUI((s) => s.closeNewSession);
  const openSession = useUI((s) => s.openSession);
  const { agents, projects, startSession, addProject } = useWorkspace();
  const prefix = useSettings((s) => s.values["git.branchPrefix"]);
  const t = useT();

  const [agentId, setAgentId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState("");
  const [worktree, setWorktree] = useState(false);
  const [branch, setBranch] = useState("");
  const [baseBranch, setBaseBranch] = useState("");
  const [branches, setBranches] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const firstInstalled = agents.find((a) => a.installState === "installed");
    setAgentId(defaults.agentId ?? firstInstalled?.id ?? agents[0]?.id ?? "");
    setProjectId(defaults.projectId ?? projects[0]?.id ?? "");
    setTitle("");
    setPrompt("");
    setModel("");
    setBranch("");
    setWorktree(false);
  }, [open, defaults, agents, projects]);

  const project = projects.find((p) => p.id === projectId);
  useEffect(() => {
    setBranches([]);
    setBaseBranch("");
    if (!open || !project?.git.isRepo) return;
    api
      .projectBranches(project.id)
      .then((b) => {
        setBranches(b);
        setBaseBranch(project.git.branch && b.includes(project.git.branch) ? project.git.branch : b[0] ?? "");
      })
      .catch(() => {});
  }, [open, project?.id, project?.git.isRepo, project?.git.branch]);

  const agent = agents.find((a) => a.id === agentId);
  const effectiveBranch = branch.trim() || (prefix ? `orbit/${slug(title || prompt.split("\n")[0])}` : slug(title || prompt.split("\n")[0]));
  const useWt = worktree && !!project?.git.isRepo;
  const canStart = !!agent && agent.installState === "installed" && !!project && project.exists && !busy;

  const submit = async () => {
    if (!canStart) return;
    setBusy(true);
    try {
      const s = await startSession({
        projectId: project!.id,
        agentId: agent!.id,
        title: title.trim(),
        prompt: prompt.trim() || undefined,
        model: model.trim() || undefined,
        useWorktree: useWt,
        branch: useWt ? effectiveBranch : undefined,
        baseBranch: useWt ? baseBranch || undefined : undefined,
        ...defaultTermSize(),
      });
      close();
      openSession(s.id);
      toast.success(tr("{agent} started", { agent: agent!.name }), { description: useWt ? tr("Worktree on {branch}", { branch: s.gitBranch ?? "" }) : project!.name });
    } catch (e) {
      toast.error(tr("Could not start session"), { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const noProjects = projects.length === 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title={t("New session")}
      description={t("Start an AI coding agent inside one of your projects.")}
      width={620}
      footer={
        <>
          <span className="flex items-center gap-1.5 text-label-12 text-gray-900">
            <Kbd>{modKey}</Kbd>
            <Kbd>Enter</Kbd> {t("to start")}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={close}>{t("Cancel")}</Button>
            <Button variant="primary" disabled={!canStart} loading={busy} onClick={() => void submit()}>
              {t("Start session")}
            </Button>
          </div>
        </>
      }
    >
      <div
        className="flex flex-col gap-5"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void submit();
        }}
      >
        <div>
          <Label>{t("Agent")}</Label>
          <div className="grid grid-cols-2 gap-2">
            {agents.map((a) => {
              const missing = a.installState !== "installed";
              const active = a.id === agentId;
              return (
                <button
                  key={a.id}
                  onClick={() => setAgentId(a.id)}
                  className={cn(
                    "relative flex items-center gap-3 rounded-md bg-bg-100 p-3 text-left shadow-border transition-shadow",
                    active ? "shadow-[0_0_0_1px_var(--ds-gray-1000)]" : "hover:shadow-[0_0_0_1px_var(--ds-gray-alpha-500)]",
                    missing && !active && "opacity-60",
                  )}
                >
                  <AgentIcon provider={a.provider} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-label-14 font-medium">{a.name}</span>
                    <span className={cn("block text-label-12", missing ? "text-amber-900" : "text-gray-900")}>
                      {missing ? installLabel(a.installState) : a.version ? `v${a.version}` : t("Installed")}
                    </span>
                  </span>
                  {active && <Check className="size-4 text-gray-1000" />}
                </button>
              );
            })}
          </div>
          {agent && agent.installState !== "installed" && (
            <div className="mt-2 flex items-start gap-2 rounded-md bg-amber-100 px-3 py-2 text-copy-13 text-amber-900 shadow-[0_0_0_1px_var(--ds-amber-400)]">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>
                {agent.installState === "broken" ? (
                  <>{agent.detectionError} {t("Fix:")} <code className="font-mono text-[12px]">{agent.installHint}</code>{t(", then re-scan in Settings → Agents.")}</>
                ) : (
                  <>{t("{agent} wasn’t found. Install it with", { agent: agent.name })} <code className="font-mono text-[12px]">{agent.installHint}</code>{t(", then re-scan in Settings → Agents.")}</>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{t("Project")}</Label>
            {noProjects ? (
              <Button
                variant="secondary"
                className="w-full"
                prefix={<FolderPlus className="size-4" />}
                onClick={() => void addProject().then((p) => p && setProjectId(p.id)).catch((e) => toast.error(String(e.message ?? e)))}
              >
                {t("Add a project folder…")}
              </Button>
            ) : (
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="secondary" className="w-full justify-start" prefix={<FolderGit2 className="size-4 text-gray-900" />} suffix={<ChevronDown className="size-3.5 text-gray-700" />}>
                    <span className="flex-1 truncate text-left">{project?.name ?? t("Select a project")}</span>
                  </Button>
                </MenuTrigger>
                <MenuContent className="max-h-[50vh] overflow-y-auto">
                  {projects.map((p) => (
                    <MenuCheckItem key={p.id} checked={p.id === projectId} onSelect={() => setProjectId(p.id)}>{p.name}</MenuCheckItem>
                  ))}
                </MenuContent>
              </Menu>
            )}
          </div>
          <div>
            <Label hint={t("optional")}>{t("Session name")}</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("e.g. Fix flaky tests")} autoFocus />
          </div>
        </div>

        <div>
          <Label hint={t("sent to the agent when it starts")}>{t("Initial prompt")}</Label>
          <Textarea rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder={t("Describe the task for the agent… (leave empty to start an interactive session)")} />
        </div>

        {agent?.capabilities.modelSelection && (
          <div>
            <Label hint={agent.configuration.defaultModel ? t("default: {model}", { model: agent.configuration.defaultModel }) : t("agent default if empty")}>{t("Model")}</Label>
            <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={agent.provider === "claude-code" ? t("e.g. opus, sonnet, or a full model id") : t("model id")} className="font-mono text-[13px]" />
          </div>
        )}

        <div className="rounded-md bg-bg-200 p-3 shadow-border">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-1.5 text-label-14 font-medium">
                <GitBranch className="size-4 text-gray-900" /> {t("Isolated Git worktree")}
              </div>
              <div className="text-label-12 text-gray-900">
                {project?.git.isRepo ? t("Run the agent on its own branch and folder, without touching your checkout.") : t("Available for Git repositories.")}
              </div>
            </div>
            <Toggle checked={useWt} disabled={!project?.git.isRepo} onChange={setWorktree} />
          </div>
          {useWt && (
            <div className="mt-3 grid grid-cols-[1fr_180px] gap-2">
              <div>
                <div className="mb-1 text-label-12 text-gray-900">{t("New branch")}</div>
                <Input value={branch} onChange={(e) => setBranch(e.target.value)} placeholder={effectiveBranch} className="font-mono text-[13px]" />
              </div>
              <div>
                <div className="mb-1 text-label-12 text-gray-900">{t("From")}</div>
                <Menu>
                  <MenuTrigger asChild>
                    <Button variant="secondary" className="w-full justify-between font-mono text-[12px]" suffix={<ChevronDown className="size-3.5 text-gray-700" />}>
                      <span className="truncate">{baseBranch || "—"}</span>
                    </Button>
                  </MenuTrigger>
                  <MenuContent align="end" className="max-h-[40vh] overflow-y-auto">
                    <MenuLabel>{t("Base branch")}</MenuLabel>
                    {branches.map((b) => (
                      <MenuCheckItem key={b} checked={b === baseBranch} onSelect={() => setBaseBranch(b)}>{b}</MenuCheckItem>
                    ))}
                  </MenuContent>
                </Menu>
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
