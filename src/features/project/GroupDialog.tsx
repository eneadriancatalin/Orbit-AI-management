import { useEffect, useMemo, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { Dialog } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { ProjectIcon } from "./ProjectIcon";
import { useT } from "@/lib/i18n";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

/** Create a group, or edit one: its name and which projects it contains. */
export function GroupDialog() {
  const t = useT();
  const req = useUI((s) => s.groupDialog);
  const close = () => useUI.getState().openGroupDialog(null);
  const projects = useWorkspace((s) => s.projects);
  const groups = useWorkspace((s) => s.groups);
  const editing = req?.groupId ? groups.find((g) => g.id === req.groupId) : undefined;

  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!req) return;
    setName(editing?.name ?? "");
    setPicked(editing ? projects.filter((p) => p.groupId === editing.id).map((p) => p.id) : (req.preselect ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  const sorted = useMemo(() => [...projects].sort((a, b) => a.name.localeCompare(b.name)), [projects]);
  const groupName = (id?: string | null) => groups.find((g) => g.id === id)?.name;

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const g = await useWorkspace.getState().saveGroup({ id: editing?.id, name: name.trim(), projectIds: picked });
      close();
      if (!editing) useUI.getState().navigate({ kind: "group", groupId: g.id });
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editing) return;
    const ok = await useUI.getState().ask({
      title: t("Delete the group “{name}”?", { name: editing.name }),
      description: t("Only the group goes away. Its projects stay in ORBIT (ungrouped) and nothing on disk is touched."),
      confirmLabel: t("Delete group"),
      danger: true,
    });
    if (!ok) return;
    try {
      await useWorkspace.getState().deleteGroup(editing.id);
      close();
      useUI.getState().navigate({ kind: "sessions", filter: "all" });
    } catch (e) {
      err(e);
    }
  };

  return (
    <Dialog
      open={!!req}
      onOpenChange={(o) => !o && close()}
      title={editing ? t("Edit group") : t("New group")}
      description={t("A group agent can read and change every project in the group at once, e.g. “check that all these sites have the same structure”.")}
      footer={
        <>
          {editing ? (
            <Button variant="tertiary" prefix={<Trash2 className="size-4" />} onClick={() => void remove()}>
              {t("Delete group")}
            </Button>
          ) : (
            <span className="text-label-13 text-gray-900">
              {picked.length === 1 ? t("{n} project selected", { n: picked.length }) : t("{n} projects selected", { n: picked.length })}
            </span>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={close}>
              {t("Cancel")}
            </Button>
            <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={() => void save()}>
              {editing ? t("Save") : t("Create group")}
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void save()}
          placeholder={t("Group name, e.g. Satellite sites")}
          maxLength={60}
        />
        <div className="max-h-[320px] overflow-y-auto rounded-lg shadow-border">
          {sorted.map((p) => {
            const on = picked.includes(p.id);
            const other = p.groupId && p.groupId !== editing?.id ? groupName(p.groupId) : undefined;
            return (
              <button
                key={p.id}
                onClick={() => toggle(p.id)}
                className="flex h-10 w-full items-center gap-3 border-b border-gray-a300 px-3 text-left text-label-14 last:border-b-0 hover:bg-gray-a100"
              >
                <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] shadow-border", on && "bg-gray-1000 text-bg-100")}>
                  {on && <Check className="size-3" strokeWidth={3} />}
                </span>
                <ProjectIcon project={p} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                {other && <span className="shrink-0 text-label-12 text-gray-800">{on ? t("moves from {name}", { name: other }) : t("in {name}", { name: other })}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}
