import { useEffect, useState } from "react";
import { Folder, FolderGit2 } from "lucide-react";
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

/** The project's website favicon when it has one, else a folder icon. */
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
  const Icon = project.git.isRepo ? FolderGit2 : Folder;
  return <Icon className={cn("size-4 shrink-0", className)} />;
}
