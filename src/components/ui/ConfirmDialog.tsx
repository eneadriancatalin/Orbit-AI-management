import { useUI } from "@/store/ui";
import { Dialog } from "./overlays";
import { Button } from "./button";
import { useT } from "@/lib/i18n";

/** Global confirmation for destructive operations (driven by `useUI().ask`). */
export function ConfirmDialog() {
  const req = useUI((s) => s.confirm);
  const t = useT();
  return (
    <Dialog
      open={!!req}
      onOpenChange={(o) => !o && req?.resolve(false)}
      title={req?.title ?? ""}
      width={460}
      footer={
        <>
          <span />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => req?.resolve(false)}>{t("Cancel")}</Button>
            <Button variant={req?.danger ? "error" : "primary"} autoFocus onClick={() => req?.resolve(true)}>
              {req?.confirmLabel}
            </Button>
          </div>
        </>
      }
    >
      <p className="text-copy-14 text-gray-900">{req?.description}</p>
    </Dialog>
  );
}
