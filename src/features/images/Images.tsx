import { useEffect, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, ExternalLink, ImageIcon, X } from "lucide-react";
import { toast } from "sonner";
import { api, type ImageRef } from "@/services/backend";
import { useUI } from "@/store/ui";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { IconButton, Spinner, Button } from "@/components/ui/button";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

// data: URLs per session+path, so thumbnails don't re-read files on every poll.
const cache = new Map<string, Promise<string>>();
function load(sessionId: string, path: string, modified = 0) {
  const k = `${sessionId}|${path}|${modified}`;
  let p = cache.get(k);
  if (!p) {
    p = api.imageData(sessionId, path);
    p.catch(() => cache.delete(k));
    cache.set(k, p);
  }
  return p;
}

function Thumb({ sessionId, img, onClick }: { sessionId: string; img: ImageRef; onClick: () => void }) {
  const t = useT();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void load(sessionId, img.path, img.modified).then((s) => alive && setSrc(s)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [sessionId, img.path, img.modified]);
  return (
    <button onClick={onClick} title={img.path} className="group flex flex-col overflow-hidden rounded-lg bg-bg-200 text-left shadow-border transition-shadow hover:shadow-[0_0_0_1.5px_var(--ds-blue-700)]">
      <span className="flex aspect-[4/3] items-center justify-center bg-[repeating-conic-gradient(var(--ds-gray-alpha-100)_0_25%,transparent_0_50%)] bg-[length:16px_16px]">
        {src ? <img src={src} alt="" className="max-h-full max-w-full object-contain" draggable={false} /> : <Spinner />}
      </span>
      <span className="truncate px-2 pt-1.5 text-label-12 text-gray-1000">{img.name}</span>
      <span className="truncate px-2 pb-1.5 text-[11px] text-gray-800">
        {img.source === "created" ? t("new") : t("mentioned")} · {relativeTime(new Date(img.modified).toISOString())}
      </span>
    </button>
  );
}

/** Images the agent of this session mentioned or created, refreshed while it runs. */
export function useSessionImages(sessionId: string | undefined, live: boolean) {
  const [images, setImages] = useState<ImageRef[]>([]);
  useEffect(() => {
    if (!sessionId) return;
    let alive = true;
    const tick = () => void api.sessionImages(sessionId).then((l) => alive && setImages(l)).catch(() => {});
    tick();
    const t = live ? setInterval(tick, 8000) : undefined;
    return () => {
      alive = false;
      if (t) clearInterval(t);
    };
  }, [sessionId, live]);
  return images;
}

export function ImagesPanel({ sessionId, images, onClose }: { sessionId: string; images: ImageRef[]; onClose: () => void }) {
  const t = useT();
  const show = (path: string) => useUI.setState({ imageView: { sessionId, path, list: images.map((i) => i.path) } });
  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-l border-gray-a300 bg-bg-100">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-gray-a300 px-3 text-label-13 font-medium">
        <span className="flex items-center gap-1.5">
          <ImageIcon className="size-3.5 text-gray-900" /> {t("Images")}
          <span className="tabular rounded-full bg-gray-a200 px-1.5 text-label-12 font-normal text-gray-900">{images.length}</span>
        </span>
        <IconButton size="tiny" onClick={onClose} aria-label={t("Close images")}>
          <X className="size-3.5" />
        </IconButton>
      </div>
      {images.length === 0 ? (
        <div className="p-4 text-label-13 text-gray-900">
          {t("No images yet. Screenshots and images the agent reads, writes or names in its output show up here.")}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 overflow-y-auto p-2">
          {images.map((img) => (
            <Thumb key={img.path} sessionId={sessionId} img={img} onClick={() => show(img.path)} />
          ))}
        </div>
      )}
    </aside>
  );
}

/** Full-size viewer with ← → between the session's images. */
export function ImageViewer() {
  const view = useUI((s) => s.imageView);
  const t = useT();
  const close = () => useUI.setState({ imageView: null });
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!view) return;
    let alive = true;
    setSrc(null);
    setError(null);
    void load(view.sessionId, view.path)
      .then((s) => alive && setSrc(s))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [view]);

  const i = view ? view.list.indexOf(view.path) : -1;
  const go = (d: number) => {
    if (!view || view.list.length < 2) return;
    const next = view.list[(i + d + view.list.length) % view.list.length];
    useUI.setState({ imageView: { ...view, path: next } });
  };

  return (
    <DialogPrimitive.Root open={!!view} onOpenChange={(o) => !o && close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/80" />
        <DialogPrimitive.Content
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") go(-1);
            if (e.key === "ArrowRight") go(1);
          }}
          className="fixed inset-6 z-50 flex animate-pop-in flex-col overflow-hidden rounded-xl bg-bg-100 shadow-modal outline-none"
        >
          <div className="flex h-12 shrink-0 items-center gap-3 border-b border-gray-a400 px-4">
            <ImageIcon className="size-4 text-gray-900" />
            <DialogPrimitive.Title className="truncate text-label-14 font-medium">{view?.path.split(/[\\/]/).pop()}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="min-w-0 flex-1 truncate font-mono text-[11px] text-gray-800">{view?.path}</DialogPrimitive.Description>
            {view && view.list.length > 1 && (
              <span className="tabular text-label-12 text-gray-900">
                {i + 1} / {view.list.length}
              </span>
            )}
            {view && (
              <Button size="small" variant="tertiary" prefix={<ExternalLink className="size-3.5" />} onClick={() => void api.imageOpen(view.sessionId, view.path).catch(err)}>
                {t("Open in viewer")}
              </Button>
            )}
            <DialogPrimitive.Close asChild>
              <IconButton aria-label={t("Close")}>
                <X className="size-4" />
              </IconButton>
            </DialogPrimitive.Close>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center bg-[repeating-conic-gradient(var(--ds-gray-alpha-100)_0_25%,transparent_0_50%)] bg-[length:24px_24px] p-6">
            {error ? <span className="text-label-14 text-gray-900">{error}</span> : src ? <img src={src} alt="" className="max-h-full max-w-full object-contain shadow-modal" /> : <Spinner />}
            {view && view.list.length > 1 && (
              <>
                <button onClick={() => go(-1)} aria-label={t("Previous image")} className={cn("absolute left-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-bg-100/80 shadow-border hover:bg-bg-100")}>
                  <ChevronLeft className="size-5" />
                </button>
                <button onClick={() => go(1)} aria-label={t("Next image")} className="absolute right-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-bg-100/80 shadow-border hover:bg-bg-100">
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
