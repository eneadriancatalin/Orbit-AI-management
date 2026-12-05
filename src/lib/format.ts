import { tr } from "@/lib/i18n";

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const s = Math.floor(diff / 1000);
  if (s < 10) return tr("just now");
  if (s < 60) return tr("{n}s ago", { n: s });
  const m = Math.floor(s / 60);
  if (m < 60) return tr("{n}m ago", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return tr("{n}h ago", { n: h });
  const d = Math.floor(h / 24);
  return tr("{n}d ago", { n: d });
}

export function duration(fromIso: string, toIso: string | null, now = Date.now()): string {
  const end = toIso ? new Date(toIso).getTime() : now;
  const total = Math.max(0, Math.floor((end - new Date(fromIso).getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function shortPath(path: string, keep = 2): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.length <= keep) return path;
  return "…/" + parts.slice(-keep).join("/");
}

export const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
export const modKey = isMac ? "⌘" : "Ctrl";
