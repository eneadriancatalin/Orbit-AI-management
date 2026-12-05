import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { Dialog } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

/** Rename a project in ORBIT (the folder on disk keeps its name). */
export function RenameDialog() {
  const t = useT();
  const id = useUI((s) => s.renameProjectId);
  const project = useWorkspace((s) => s.projects.find((p) => p.id === id));
  const close = () => useUI.setState({ renameProjectId: null });
  const [name, setName] = useState("");
  useEffect(() => setName(project?.name ?? ""), [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const n = name.trim();
    if (!project || !n) return;
    try {
      await useWorkspace.getState().updateProject(project.id, { name: n.slice(0, 100) });
      close();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog
      open={!!project}
      onOpenChange={(o) => !o && close()}
      title={t("Rename project")}
      description={<>{t("Only the name shown in ORBIT changes. The folder")} <span className="font-mono text-[12px]">{project?.path}</span> {t("stays as it is.")}</>}
      width={460}
      footer={
        <>
          <span />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={close}>{t("Cancel")}</Button>
            <Button variant="primary" disabled={!name.trim()} onClick={() => void save()}>{t("Rename")}</Button>
          </div>
        </>
      }
    >
      <Input autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} />
    </Dialog>
  );
}
