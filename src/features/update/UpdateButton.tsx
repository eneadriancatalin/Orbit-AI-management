import { useEffect, useState } from "react";
import { ArrowDownToLine, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, on, type UpdateInfo } from "@/services/backend";
import { useUI } from "@/store/ui";
import { isLive, useWorkspace } from "@/store/workspace";
import { tr, useT } from "@/lib/i18n";

const EVERY = 3 * 60 * 60 * 1000; // re-check every 3 hours

/** Sidebar button that appears only when a newer ORBIT release exists. */
export function UpdateButton() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const t = useT();

  useEffect(() => {
    if (import.meta.env.DEV) return; // dev builds never self-update
    const check = () => void api.updateCheck().then(setInfo).catch(() => {});
    const first = setTimeout(check, 4000);
    const timer = setInterval(check, EVERY);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let off: (() => void) | undefined;
    void on<{ downloaded: number; total: number | null }>("update-progress", (p) => {
      if (p.total) setPct(Math.min(100, Math.round((p.downloaded / p.total) * 100)));
    }).then((u) => (off = u));
    return () => off?.();
  }, []);

  if (!info) return null;

  const install = async () => {
    const running = useWorkspace.getState().sessions.filter(isLive).length;
    const ok = await useUI.getState().ask({
      title: tr("Update ORBIT to {version}?", { version: info.version }),
      description:
        (running > 0
          ? (running > 1
              ? tr("{n} running agents will be stopped. You can resume them after the restart.", { n: running })
              : tr("1 running agent will be stopped. You can resume it after the restart.")) + " "
          : "") + tr("ORBIT downloads the update, installs it and restarts by itself."),
      confirmLabel: tr("Update and restart"),
    });
    if (!ok) return;
    setPct(0);
    try {
      await api.updateInstall();
    } catch (e) {
      setPct(null);
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <button
      onClick={() => void install()}
      disabled={pct !== null}
      className="mb-1 flex h-9 w-full items-center gap-2.5 rounded-md bg-blue-700 px-2.5 text-label-14 font-medium text-white transition-colors hover:opacity-90 disabled:opacity-80"
    >
      {pct === null ? <ArrowDownToLine className="size-4" /> : <Loader2 className="size-4 animate-spin" />}
      <span className="flex-1 truncate text-left">{pct === null ? t("Update to {version}", { version: info.version }) : t("Updating… {pct}%", { pct })}</span>
    </button>
  );
}
