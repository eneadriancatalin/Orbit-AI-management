import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { getTerminal, syncSize } from "./registry";
import { IconButton } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

/** Mounts the session's persistent xterm instance and keeps it fitted. */
export function TerminalPane({ sessionId, focusKey }: { sessionId: string; focusKey?: number }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const entry = getTerminal(sessionId);
    el.appendChild(entry.host);
    const fit = () => {
      try {
        if (el.clientWidth > 0 && el.clientHeight > 0) entry.fit.fit();
      } catch {
        /* ignore */
      }
    };
    const ro = new ResizeObserver(() => requestAnimationFrame(fit));
    ro.observe(el);
    void entry.ready.then(() => {
      fit();
      syncSize(sessionId);
      entry.term.focus();
    });
    return () => {
      ro.disconnect();
      if (entry.host.parentElement === el) el.removeChild(entry.host);
    };
  }, [sessionId]);

  useEffect(() => {
    if (focusKey) getTerminal(sessionId).term.focus();
  }, [focusKey, sessionId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // With two panes, Ctrl+F searches the one that has focus.
      const root = ref.current?.parentElement;
      if (root && !root.contains(document.activeElement) && document.querySelectorAll("[data-terminal-pane]").length > 1) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchRef.current?.select());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const find = (dir: "next" | "prev") => {
    const { search } = getTerminal(sessionId);
    const opts = { caseSensitive: false, decorations: { matchOverviewRuler: "#ffb224", activeMatchColorOverviewRuler: "#ffb224", matchBackground: "#4d2a00", activeMatchBackground: "#a35200" } };
    if (dir === "next") search.findNext(query, opts);
    else search.findPrevious(query, opts);
  };

  return (
    <div className="relative h-full w-full" data-terminal-pane>
      <div ref={ref} className="h-full w-full px-3 py-2" />
      {searchOpen && (
        <div className="absolute right-4 top-3 z-10 flex animate-pop-in items-center gap-1 rounded-lg bg-bg-100 p-1 shadow-menu">
          <Search className="ml-1.5 size-3.5 text-gray-800" />
          <input
            ref={searchRef}
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              getTerminal(sessionId).search.findNext(e.target.value, { incremental: true });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") find(e.shiftKey ? "prev" : "next");
              if (e.key === "Escape") {
                setSearchOpen(false);
                getTerminal(sessionId).search.clearDecorations();
                getTerminal(sessionId).term.focus();
              }
            }}
            placeholder={t("Search output")}
            className="h-7 w-48 bg-transparent px-1 text-label-13 outline-none placeholder:text-gray-700"
          />
          <IconButton size="tiny" onClick={() => find("prev")} aria-label={t("Previous match")}><ChevronUp className="size-4" /></IconButton>
          <IconButton size="tiny" onClick={() => find("next")} aria-label={t("Next match")}><ChevronDown className="size-4" /></IconButton>
          <IconButton
            size="tiny"
            onClick={() => {
              setSearchOpen(false);
              getTerminal(sessionId).search.clearDecorations();
            }}
            aria-label={t("Close search")}
          >
            <X className="size-4" />
          </IconButton>
        </div>
      )}
    </div>
  );
}
