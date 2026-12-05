import { useEffect, useState } from "react";
import { Check, FolderGit2, GitBranch, Info } from "lucide-react";
import { toast } from "sonner";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { cn } from "@/lib/cn";
import { modKey } from "@/lib/format";
import { Dialog } from "@/components/ui/overlays";
import { Button } from "@/components/ui/button";
import { Input, Kbd, Textarea, Toggle } from "@/components/ui/primitives";
import { AgentIcon } from "@/components/brand/AgentIcon";
import { Menu, MenuCheckItem, MenuContent, MenuTrigger } from "@/components/ui/overlays";

function Label({ children }: { children: React.ReactNode }) {
  return <div className="mb-1.5 text-label-13 font-medium text-gray-900">{children}</div>;
}

export function NewSessionDialog() {
  const open = useUI((s) => s.newSessionOpen);
  const defaults = useUI((s) => s.newSessionDefaults);
  const close = useUI((s) => s.closeNewSession);
  const { agents, projects } = useWorkspace();

  const [agentId, setAgentId] = useState<string>("");
  const [projectId, setProjectId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [worktree, setWorktree] = useState(true);
  const [branch, setBranch] = useState("");

  useEffect(() => {
    if (!open) return;
    const firstInstalled = agents.find((a) => a.installState === "installed");
    setAgentId(defaults.agentId ?? firstInstalled?.id ?? agents[0]?.id ?? "");
    setProjectId(defaults.projectId ?? projects[0]?.id ?? "");
    setTitle("");
    setPrompt("");
    setBranch("");
    setWorktree(true);
  }, [open, defaults, agents, projects]);

  const agent = agents.find((a) => a.id === agentId);
  const project = projects.find((p) => p.id === projectId);
  const slug = (title || "new-session").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const effectiveBranch = branch || `orbit/${slug}`;
  const canStart = !!agent && agent.installState === "installed" && !!project;

  const submit = () => {
    if (!canStart) return;
    close();
    toast("Session launch arrives in Phase 4", {
      description: `${agent!.name} in ${project!.name}${worktree && project!.git.isRepo ? ` on ${effectiveBranch}` : ""}. The process manager isn't wired yet, so nothing was started.`,
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="New session"
      description="Start an AI coding agent inside one of your projects."
      width={600}
      footer={
        <>
          <span className="flex items-center gap-1.5 text-label-12 text-gray-900">
            <Kbd>{modKey}</Kbd><Kbd>Enter</Kbd> to start
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button variant="primary" disabled={!canStart} onClick={submit}>Start session</Button>
          </div>
        </>
      }
    >
      <div
        className="flex flex-col gap-5"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submit();
        }}
      >
        <div>
          <Label>Agent</Label>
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
                  )}
                >
                  <AgentIcon provider={a.provider} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-label-14 font-medium">{a.name}</span>
                    <span className={cn("block text-label-12", missing ? "text-amber-900" : "text-gray-900")}>
                      {missing ? "Not installed" : a.version ? `v${a.version}` : "Installed"}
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
              {agent.name} wasn’t found. Install its CLI or configure a path in Settings → Agents.
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Project</Label>
            <Menu>
              <MenuTrigger asChild>
                <Button variant="secondary" className="w-full justify-start" prefix={<FolderGit2 className="size-4 text-gray-900" />}>
                  <span className="flex-1 truncate text-left">{project?.name ?? "Select a project"}</span>
                </Button>
              </MenuTrigger>
              <MenuContent>
                {projects.map((p) => (
                  <MenuCheckItem key={p.id} checked={p.id === projectId} onSelect={() => setProjectId(p.id)}>{p.name}</MenuCheckItem>
                ))}
              </MenuContent>
            </Menu>
          </div>
          <div>
            <Label>Session name</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fix flaky tests" autoFocus />
          </div>
        </div>

        <div>
          <Label>Initial prompt</Label>
          <Textarea rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe the task for the agent…" />
        </div>

        <div className="rounded-md bg-bg-200 p-3 shadow-border">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-1.5 text-label-14 font-medium">
                <GitBranch className="size-4 text-gray-900" /> Isolated Git worktree
              </div>
              <div className="text-label-12 text-gray-900">
                {project?.git.isRepo ? "Run the agent on its own branch without touching your checkout." : "This project isn’t a Git repository."}
              </div>
            </div>
            <Toggle checked={worktree && !!project?.git.isRepo} disabled={!project?.git.isRepo} onChange={setWorktree} />
          </div>
          {worktree && project?.git.isRepo && (
            <div className="mt-3 flex items-center gap-2">
              <span className="text-label-12 text-gray-900">Branch</span>
              <Input value={branch} onChange={(e) => setBranch(e.target.value)} placeholder={effectiveBranch} className="font-mono text-[13px]" wrapperClassName="flex-1" />
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
