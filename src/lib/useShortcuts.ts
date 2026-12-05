import { useEffect } from "react";
import { useUI } from "@/store/ui";

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}

/** Global keyboard shortcuts. Listed in Settings → Keyboard Shortcuts. */
export function useGlobalShortcuts() {
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();

      if (mod && k === "k") { e.preventDefault(); ui.setPaletteOpen(!ui.paletteOpen); return; }
      if (ui.paletteOpen || ui.newSessionOpen) return;

      if (mod && k === "n") { e.preventDefault(); ui.openNewSession(); return; }
      if (mod && k === "b") { e.preventDefault(); ui.toggleSidebar(); return; }
      if (mod && k === "i") { e.preventDefault(); ui.toggleInspector(); return; }
      if (mod && k === "g") { e.preventDefault(); ui.setViewMode(ui.viewMode === "grid" ? "list" : "grid"); return; }
      if (mod && k === ",") { e.preventDefault(); ui.navigate({ kind: "settings", section: "general" }); return; }
      if (isTyping(e) || mod || e.altKey) return;

      if (k === "escape") { ui.selectSession(null); return; }
      if (k === "/") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('input[placeholder="Filter sessions…"]')?.focus();
        return;
      }
      if (k === "?") { ui.navigate({ kind: "settings", section: "shortcuts" }); return; }
      if (k === "g") { pendingG = Date.now(); return; }
      if (Date.now() - pendingG < 800) {
        pendingG = 0;
        if (k === "a") ui.navigate({ kind: "sessions", filter: "all" });
        if (k === "w") ui.navigate({ kind: "sessions", filter: "waiting" });
        if (k === "s") ui.navigate({ kind: "settings", section: "general" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
