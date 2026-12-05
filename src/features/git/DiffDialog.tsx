import { useCallback, useEffect, useMemo, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { FileDiff as FileDiffIcon, GitCommitHorizontal, RefreshCw, X, GitBranch } from "lucide-react";
import { toast } from "sonner";
import type { ChangedFile, FileDiff } from "@/types/domain";
import { api } from "@/services/backend";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { cn } from "@/lib/cn";
import { useT, tr } from "@/lib/i18n";
import { Button, IconButton, Spinner } from "@/components/ui/button";
import { EmptyState, Input } from "@/components/ui/primitives";

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  M: { label: "M", cls: "text-amber-900" },
  A: { label: "A", cls: "text-green-900" },
  D: { label: "D", cls: "text-red-900" },
  R: { label: "R", cls: "text-blue-900" },
  "?": { label: "U", cls: "text-green-900" },
};

/** Unified diff renderer with old/new line numbers. */
function DiffBody({ diff }: { diff: FileDiff }) {
  const t = useT();
  const rows = useMemo(() => {
    const out: { kind: "hunk" | "add" | "del" | "ctx" | "meta"; text: string; a?: number; b?: number }[] = [];
    let a = 0;
    let b = 0;
    let inHunk = false;
    for (const line of diff.diff.split("\n")) {
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
      if (m) {
        a = Number(m[1]);
        b = Number(m[2]);
        inHunk = true;
        out.push({ kind: "hunk", text: line });
      } else if (!inHunk) {
        continue; // skip file headers
      } else if (line.startsWith("+")) {
        out.push({ kind: "add", text: line.slice(1), b: b++ });
      } else if (line.startsWith("-")) {
        out.push({ kind: "del", text: line.slice(1), a: a++ });
      } else if (line.startsWith("\\")) {
        out.push({ kind: "meta", text: line });
      } else if (line.length || out.length) {
        out.push({ kind: "ctx", text: line.slice(1), a: a++, b: b++ });
      }
    }
    return out;
  }, [diff]);

  if (diff.binary) return <EmptyState title={t("Binary file")} description={t("ORBIT doesn't render binary diffs.")} />;
  if (!rows.length) return <EmptyState title={t("No textual changes")} description={t("The file differs only in mode or is empty.")} />;
  return (
    <div className="selectable min-w-fit font-mono text-[12px] leading-[20px]">
      {rows.map((r, i) =>
        r.kind === "hunk" ? (
          <div key={i} className="sticky left-0 bg-blue-100 px-4 text-blue-900">{r.text}</div>
        ) : (
          <div
            key={i}
            className={cn(
              "grid grid-cols-[48px_48px_16px_1fr] whitespace-pre",
              r.kind === "add" && "bg-green-100",
              r.kind === "del" && "bg-red-100",
              r.kind === "meta" && "text-gray-800",
            )}
          >
            <span className="select-none pr-2 text-right text-gray-700">{r.a ?? ""}</span>
            <span className="select-none pr-2 text-right text-gray-700">{r.b ?? ""}</span>
            <span className={cn("select-none", r.kind === "add" ? "text-green-900" : r.kind === "del" ? "text-red-900" : "text-gray-700")}>
              {r.kind === "add" ? "+" : r.kind === "del" ? "−" : ""}
            </span>
            <span className="pr-6">{r.text}</span>
          </div>
        ),
      )}
      {diff.truncated && <div className="px-4 py-2 text-gray-800">{t("Diff truncated at 512 KB.")}</div>}
    </div>
  );
}

export function DiffDialog() {
  const sessionId = useUI((s) => s.diffSessionId);
  const openDiff = useUI((s) => s.openDiff);
  const t = useT();
  const session = useWorkspace((s) => s.sessions.find((x) => x.id === sessionId));
  const [files, setFiles] = useState<ChangedFile[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [diff, setDiff] = useState<FileDiff | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const loadFiles = useCallback(async () => {
    if (!sessionId) return;
    setFiles(null);
    setError(null);
    try {
      const f = await api.changes(sessionId);
      setFiles(f);
      setActive((cur) => (cur && f.some((x) => x.path === cur) ? cur : f[0]?.path ?? null));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setFiles([]);
    }
  }, [sessionId]);

  useEffect(() => {
    if (sessionId) void loadFiles();
    else {
      setFiles(null);
      setActive(null);
      setDiff(null);
    }
  }, [sessionId, loadFiles]);

  useEffect(() => {
    if (!sessionId || !active) {
      setDiff(null);
      return;
    }
    let alive = true;
    setLoadingDiff(true);
    api
      .fileDiff(sessionId, active)
      .then((d) => alive && setDiff(d))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoadingDiff(false));
    return () => {
      alive = false;
    };
  }, [sessionId, active]);

  const [message, setMessage] = useState("");
  const [committing, setCommitting] = useState(false);
  useEffect(() => setMessage(""), [sessionId]);
  const commit = async () => {
    if (!sessionId || !files?.length || !message.trim()) return;
    const ok = await useUI.getState().ask({
      title: session?.gitBranch
        ? files.length > 1
          ? tr("Commit {n} files to {branch}?", { n: files.length, branch: session.gitBranch })
          : tr("Commit {n} file to {branch}?", { n: files.length, branch: session.gitBranch })
        : files.length > 1
          ? tr("Commit {n} files?", { n: files.length })
          : tr("Commit {n} file?", { n: files.length }),
      description: tr("Every change shown here is staged and committed with “{message}”. Nothing is pushed.", { message: message.trim().split("\n")[0].slice(0, 80) }),
      confirmLabel: tr("Commit"),
    });
    if (!ok) return;
    setCommitting(true);
    try {
      const hash = await api.gitCommit(sessionId, message.trim());
      toast.success(tr("Committed {hash}", { hash }), { description: tr("Not pushed. Push from your Git tool when you're ready.") });
      setMessage("");
      void loadFiles();
      void useWorkspace.getState().refreshProjects();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCommitting(false);
    }
  };

  const totals = (files ?? []).reduce((t, f) => ({ a: t.a + f.additions, d: t.d + f.deletions }), { a: 0, d: 0 });

  return (
    <DialogPrimitive.Root open={!!sessionId} onOpenChange={(o) => !o && openDiff(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/50" />
        <DialogPrimitive.Content className="fixed inset-6 z-50 flex animate-pop-in flex-col overflow-hidden rounded-xl bg-bg-100 shadow-modal outline-none">
          <div className="flex h-14 shrink-0 items-center gap-3 border-b border-gray-a400 px-5">
            <FileDiffIcon className="size-4 text-gray-900" />
            <DialogPrimitive.Title className="text-heading-16">{t("Changes")}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="flex min-w-0 items-center gap-2 truncate text-label-13 text-gray-900">
              <span className="truncate">{session?.title}</span>
              {session?.gitBranch && (
                <span className="flex items-center gap-1 font-mono text-[12px]">
                  <GitBranch className="size-3" />
                  {session.gitBranch}
                  {session.worktreePath && session.baseBranch && <span className="text-gray-700">{t("vs {branch}", { branch: session.baseBranch })}</span>}
                </span>
              )}
            </DialogPrimitive.Description>
            <span className="tabular ml-auto font-mono text-[12px]">
              <span className="text-green-900">+{totals.a}</span> <span className="text-red-900">−{totals.d}</span>
            </span>
            <IconButton onClick={() => void loadFiles()} aria-label={t("Refresh")}><RefreshCw className="size-4" /></IconButton>
            <DialogPrimitive.Close asChild>
              <IconButton aria-label={t("Close")}><X className="size-4" /></IconButton>
            </DialogPrimitive.Close>
          </div>
          <div className="flex min-h-0 flex-1">
            <div className="w-[300px] shrink-0 overflow-y-auto border-r border-gray-a400 bg-bg-200 p-2">
              {files === null ? (
                <div className="flex justify-center py-10"><Spinner /></div>
              ) : files.length === 0 ? (
                <div className="px-3 py-10 text-center text-label-13 text-gray-800">{error ?? t("No changes in this session's working tree.")}</div>
              ) : (
                files.map((f) => (
                  <button
                    key={f.path}
                    onClick={() => setActive(f.path)}
                    className={cn("flex h-8 w-full items-center gap-2 rounded-md px-2 text-left", active === f.path ? "bg-gray-a200" : "hover:bg-gray-a100")}
                    title={f.path}
                  >
                    <span className={cn("w-3 font-mono text-[11px] font-semibold", STATUS_STYLE[f.status]?.cls)}>{STATUS_STYLE[f.status]?.label}</span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[12px]" style={{ direction: "rtl", textAlign: "left" }}>
                      {f.path}
                    </span>
                    <span className="tabular font-mono text-[11px] text-green-900">+{f.additions}</span>
                    <span className="tabular font-mono text-[11px] text-red-900">−{f.deletions}</span>
                  </button>
                ))
              )}
            </div>
            <div className="min-w-0 flex-1 overflow-auto">
              {active && (
                <div className="sticky top-0 z-10 border-b border-gray-a400 bg-bg-100 px-4 py-2 font-mono text-[12px]">{active}</div>
              )}
              {loadingDiff ? <div className="flex justify-center py-10"><Spinner /></div> : diff ? <DiffBody diff={diff} /> : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3 border-t border-gray-a400 bg-bg-200 px-5 py-2.5">
            <span className="shrink-0 text-label-12 text-gray-900">{t("ORBIT never commits, merges or pushes on its own.")}</span>
            <Input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void commit()}
              placeholder={t("Commit message…")}
              maxLength={5000}
              wrapperClassName="flex-1"
              disabled={!files?.length}
            />
            <Button variant="primary" loading={committing} disabled={!files?.length || !message.trim()} prefix={<GitCommitHorizontal className="size-4" />} onClick={() => void commit()}>
              {files?.length ? (files.length > 1 ? t("Commit {n} files", { n: files.length }) : t("Commit {n} file", { n: files.length })) : t("Commit")}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
