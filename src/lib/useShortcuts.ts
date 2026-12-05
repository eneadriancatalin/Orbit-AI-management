import { useEffect } from "react";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}

/** Global keyboard shortcuts. Listed in Settings → Keyboard Shortcuts. */
export function useGlobalShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();

      if (mod && k === "k") { e.preventDefault(); ui.setPaletteOpen(!ui.paletteOpen); return; }
      if (ui.paletteOpen || ui.newSessionOpen) return;

      if (mod && k === "n") {
        // New session in the current project: show its start panel.
        e.preventDefault();
        const r = ui.route;
        const ws = useWorkspace.getState();
        const ses = r.kind === "session" ? ws.sessions.find((s) => s.id === r.sessionId) : undefined;
        const gid = r.kind === "group" ? r.groupId : ses?.groupId;
        if (gid) { ui.navigate({ kind: "group", groupId: gid, fresh: true }); return; }
        const pid = r.kind === "project" ? r.projectId : ses ? ses.projectId : ws.projects[0]?.id;
        if (pid) ui.navigate({ kind: "project", projectId: pid, fresh: true });
        return;
      }
      if (mod && k === ",") { e.preventDefault(); ui.navigate({ kind: "settings", section: "general" }); return; }
      if (isTyping(e) || mod || e.altKey) return;
      if (k === "?") { ui.navigate({ kind: "settings", section: "shortcuts" }); return; }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
