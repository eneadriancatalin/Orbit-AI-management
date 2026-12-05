import { useEffect, useState } from "react";
import type { Project } from "@/types/domain";
import { api } from "@/services/backend";
import { cn } from "@/lib/cn";

// Favicons are read once per project per app run.
const cache = new Map<string, Promise<string | null>>();

function loadIcon(id: string) {
  let p = cache.get(id);
  if (!p) {
    p = api.projectIcon(id).catch(() => null);
    cache.set(id, p);
  }
  return p;
}

/** Identity hues (green/amber/red stay reserved for status). */
const HUES = ["blue", "purple", "pink", "teal"] as const;
export function projectHue(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}
const AVATAR: Record<(typeof HUES)[number], string> = {
  blue: "bg-[color-mix(in_srgb,var(--ds-blue-700)_24%,transparent)] text-blue-900",
  purple: "bg-[color-mix(in_srgb,var(--ds-purple-700)_26%,transparent)] text-purple-900",
  pink: "bg-[color-mix(in_srgb,var(--ds-pink-700)_24%,transparent)] text-pink-900",
  teal: "bg-[color-mix(in_srgb,var(--ds-teal-700)_24%,transparent)] text-teal-900",
};

/** First meaningful letter: skips prefixes like "ARC - ". */
function initial(name: string) {
  const parts = name.split(/\s+-\s+/);
  const base = (parts.length > 1 ? parts[parts.length - 1] : name).trim();
  return (base.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
}

/** The project's website favicon when it has one, else a coloured letter avatar. */
export function ProjectIcon({ project, className }: { project: Project; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let alive = true;
    setBroken(false);
    void loadIcon(project.id).then((s) => alive && setSrc(s));
    return () => {
      alive = false;
    };
  }, [project.id]);

  if (src && !broken) {
    return <img src={src} alt="" draggable={false} onError={() => setBroken(true)} className={cn("size-4 shrink-0 rounded-[3px] object-contain", className)} />;
  }
  return (
    <span
      aria-hidden
      className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] text-[10px] font-semibold leading-none", AVATAR[projectHue(project.id)], className)}
    >
      {initial(project.name)}
    </span>
  );
}
