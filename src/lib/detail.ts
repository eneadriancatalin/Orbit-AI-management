import type { Session } from "@/types/domain";
import { tr } from "@/lib/i18n";

/** The "what it is doing / asking" line of a live session, ready to show. */
export function detailText(s: Session): string | undefined {
  const d = s.detail;
  if (!d || (s.status !== "running" && s.status !== "waiting")) return undefined;
  if (d.kind === "permission") return tr("Wants to run {what}", { what: d.text });
  return d.text || undefined;
}
