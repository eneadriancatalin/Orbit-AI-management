import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import type { Group, Project, Session } from "@/types/domain";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { api } from "@/services/backend";
import { isLive, useWorkspace } from "@/store/workspace";
import { Dialog } from "@/components/ui/overlays";
import { Textarea } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/status";
import { ProjectIcon } from "./ProjectIcon";
import { GroupIcons } from "./ProjectView";

/** Running agents of a group: its group agents and the agents of its projects (nested groups too). */
export function groupAgents(sessions: Session[], groups: Group[], group: Group, members: Project[]): Session[] {
  const ids = new Set(members.map((p) => p.id));
  const inTree = (gid: string) => {
    for (let g: Group | undefined = groups.find((x) => x.id === gid); g; g = groups.find((x) => x.id === g!.parentId)) {
      if (g.id === group.id) return true;
    }
    return false;
  };
  return sessions.filter((s) => isLive(s) && (s.groupId ? inTree(s.groupId) : ids.has(s.projectId)));
}

/** One message, typed into every chosen running agent of a group (e.g. "now commit"). */
export function BroadcastDialog({ open, onClose, group, members }: { open: boolean; onClose: () => void; group: Group; members: Project[] }) {
  const t = useT();
  const sessions = useWorkspace((s) => s.sessions);
  const groups = useWorkspace((s) => s.groups);
  const projects = useWorkspace((s) => s.projects);
  const targets = useMemo(() => groupAgents(sessions, groups, group, members), [sessions, groups, group, members]);
  const [text, setText] = useState("");
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setOff([]);
  }, [open]);

  const chosen = targets.filter((s) => !off.includes(s.id));
  const send = async () => {
    if (!text.trim() || !chosen.length) return;
    setBusy(true);
    const results = await Promise.allSettled(chosen.map((s) => api.sendMessage(s.id, text.trim())));
    setBusy(false);
    const ok = results.filter((r) => r.status === "fulfilled").length;
    if (ok < chosen.length) toast.error(t("Sent to {ok} of {n} agents", { ok, n: chosen.length }));
    else toast.success(ok === 1 ? t("Sent to 1 agent") : t("Sent to {n} agents", { n: ok }));
    setText("");
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t("Message to all agents in {name}", { name: group.name })}
      description={t("The same message is typed into each chosen agent, as if you wrote it there.")}
      footer={
        <>
          <span className="text-label-13 text-gray-900">{chosen.length === 1 ? t("1 agent") : t("{n} agents", { n: chosen.length })}</span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary" loading={busy} disabled={!text.trim() || !chosen.length} onClick={() => void send()}>
              {t("Send")}
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Textarea
          autoFocus
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send();
          }}
          placeholder={t("e.g. Commit what you changed, with a short message")}
        />
        <div className="max-h-[260px] overflow-y-auto rounded-lg shadow-border">
          {targets.length === 0 && <div className="px-3 py-4 text-label-13 text-gray-800">{t("No agent is running in this group.")}</div>}
          {targets.map((s) => {
            const on = !off.includes(s.id);
            const p = projects.find((x) => x.id === s.projectId);
            const g = s.groupId ? groups.find((x) => x.id === s.groupId) : undefined;
            return (
              <button
                key={s.id}
                onClick={() => setOff((o) => (on ? [...o, s.id] : o.filter((x) => x !== s.id)))}
                className="flex h-11 w-full items-center gap-3 border-b border-gray-a300 px-3 text-left last:border-b-0 hover:bg-gray-a100"
              >
                <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] shadow-border", on && "bg-gray-1000 text-bg-100")}>
                  {on && <Check className="size-3" strokeWidth={3} />}
                </span>
                {g ? <GroupIcons members={members} max={2} /> : p ? <ProjectIcon project={p} /> : null}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-label-13 font-medium text-gray-1000">{g?.name ?? p?.name}</span>
                  <span className="truncate text-label-12 text-gray-900">{s.title}</span>
                </span>
                <StatusDot status={s.status} />
              </button>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}
