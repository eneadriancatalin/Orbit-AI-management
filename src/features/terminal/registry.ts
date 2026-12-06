/**
 * One xterm.js instance per session, kept alive across tab switches so
 * scrollback and state survive navigation. Output arrives through a single
 * global `pty-output` listener and is routed by session id; events whose
 * `seq` is not newer than the attach snapshot are skipped (no duplicates).
 */
import { Terminal, type ILink, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { pastedImage } from "@/lib/pasteImage";
import { useUI } from "@/store/ui";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import { api, on, runtime } from "@/services/backend";
import { useSettings } from "@/store/settings";
import { tr } from "@/lib/i18n";

export interface TermEntry {
  id: string;
  term: Terminal;
  fit: FitAddon;
  search: SearchAddon;
  host: HTMLDivElement;
  seq: number;
  ready: Promise<void>;
  live: boolean;
}

const entries = new Map<string, TermEntry>();
// Dev builds: the live terminals, for inspecting them from devtools.
if (import.meta.env.DEV) (window as unknown as { __TERMS__: typeof entries }).__TERMS__ = entries;
let listening = false;

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function terminalTheme(): ITheme {
  const dark = document.documentElement.classList.contains("dark");
  return dark
    ? {
        background: "#1f1f1f",
        foreground: "#cccccc",
        cursor: "#cccccc",
        cursorAccent: "#1f1f1f",
        selectionBackground: "rgba(0, 110, 254, 0.45)",
        black: "#3a3a3a", red: "#ff6166", green: "#62c073", yellow: "#f2a20d", blue: "#47a8ff", magenta: "#bf7af0", cyan: "#0ac7b4", white: "#cccccc",
        brightBlack: "#878787", brightRed: "#ff8589", brightGreen: "#7fd88f", brightYellow: "#ffc53d", brightBlue: "#70b8ff", brightMagenta: "#d09cf7", brightCyan: "#3dd9c6", brightWhite: "#ffffff",
      }
    : {
        background: cssVar("--ds-background-100") || "#ffffff",
        foreground: "#171717",
        cursor: "#171717",
        cursorAccent: "#ffffff",
        selectionBackground: "rgba(0, 107, 255, 0.25)",
        black: "#171717", red: "#cb2a2f", green: "#297a3a", yellow: "#aa4d00", blue: "#0068d6", magenta: "#7820bc", cyan: "#067a6e", white: "#666666",
        brightBlack: "#8f8f8f", brightRed: "#e5484d", brightGreen: "#45a557", brightYellow: "#ffb224", brightBlue: "#006bff", brightMagenta: "#8e4ec6", brightCyan: "#12a594", brightWhite: "#171717",
      };
}

function ensureListener() {
  if (listening) return;
  listening = true;
  void on<{ sessionId: string; seq: number; data: string }>("pty-output", ({ sessionId, seq, data }) => {
    const e = entries.get(sessionId);
    if (!e) return;
    void e.ready.then(() => {
      if (seq <= e.seq) return;
      e.seq = seq;
      e.live = true;
      e.term.write(data);
    });
  });
}

async function copySelection(term: Terminal) {
  const sel = term.getSelection();
  if (sel) await navigator.clipboard.writeText(sel);
}

/**
 * Pixel-smooth wheel scrolling. xterm only draws whole rows, so a wheel step
 * jumps line by line even with its own smoothing. Here the scroll position is
 * kept in pixels: whole rows go to xterm, the remainder shifts the screen with
 * a transform, and each gesture settles on a row boundary.
 */
/**
 * Turns off the modes a terminal app may have left on: mouse reporting,
 * focus events, bracketed paste, the alternate screen. An app that exits (or
 * switches renderer, like Claude Code's /tui) without turning mouse reporting
 * off leaves the wheel going to an app that ignores it: no scrolling.
 */
const RESET_MODES = "\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1005l\x1b[?1006l\x1b[?1015l\x1b[?1004l\x1b[?2004l\x1b[?1049l\x1b[?25h";

/** The agent's process is gone: drop the modes it left on (see RESET_MODES). */
export function releaseTerminal(sessionId: string) {
  const e = entries.get(sessionId);
  if (e && (e.term.modes.mouseTrackingMode !== "none" || e.term.buffer.active.type === "alternate")) e.term.write(RESET_MODES);
}

function smoothWheel(term: Terminal, host: HTMLElement) {
  let pos = 0; // px from the top of the buffer
  let target = 0;
  let frame = 0;
  let last = 0;
  const screen = () => term.element?.querySelector<HTMLElement>(".xterm-screen") ?? null;
  const rowH = () => (screen()?.clientHeight || 0) / term.rows || 16;
  const maxPx = () => term.buffer.active.baseY * rowH();

  // The row xterm has actually drawn at the top. xterm draws a frame after
  // scrollToLine, so the offset is measured from what is on screen, not from
  // the row just asked for; otherwise the text jumps a row at each boundary.
  let drawn = term.buffer.active.viewportY;
  const offset = () => {
    const el = screen();
    if (!el) return;
    const off = pos - drawn * rowH();
    el.style.transform = Math.abs(off) > 0.5 && (frame || pos !== target) ? `translateY(${-off}px)` : "";
  };
  term.onRender(() => {
    drawn = term.buffer.active.viewportY;
    offset();
  });
  const apply = () => {
    const h = rowH();
    const line = Math.min(Math.floor(pos / h + 1e-4), term.buffer.active.baseY);
    if (term.buffer.active.viewportY !== line) term.scrollToLine(line);
    offset();
  };
  const step = (now: number) => {
    const dt = Math.min(48, now - (last || now));
    last = now;
    pos += (target - pos) * (1 - Math.exp(-dt / 55));
    if (Math.abs(target - pos) < 0.5) pos = target;
    apply();
    frame = pos === target ? 0 : requestAnimationFrame(step);
  };

  host.style.overflow = "hidden";
  // Capture phase: xterm's own scrollbar would otherwise scroll as well.
  host.addEventListener("wheel", (ev) => {
    // Apps that use the mouse (full-screen TUIs) get the wheel themselves;
    // with Shift it always scrolls the history.
    if (ev.ctrlKey || term.buffer.active.type === "alternate" || (term.modes.mouseTrackingMode !== "none" && !ev.shiftKey)) return;
    ev.preventDefault();
    ev.stopPropagation();
    const h = rowH();
    if (!frame) pos = target = term.buffer.active.viewportY * h;
    const dy = ev.deltaMode === 1 ? ev.deltaY * h : ev.deltaMode === 2 ? ev.deltaY * term.rows * h : ev.deltaY;
    // Settle on a row boundary so text never rests half-cut.
    target = Math.max(0, Math.min(maxPx(), Math.round((target + dy * (ev.altKey ? 5 : 1)) / h) * h));
    if (!frame && target !== pos) {
      last = 0;
      frame = requestAnimationFrame(step);
    }
  }, { capture: true, passive: false });
  // Output, typing or the scrollbar moved the view: drop any pending glide.
  term.onScroll(() => {
    if (frame && Math.abs(term.buffer.active.viewportY - Math.floor(pos / rowH() + 1e-4)) > 1) {
      cancelAnimationFrame(frame);
      frame = 0;
      const el = screen();
      if (el) el.style.transform = "";
    }
  });
}

export function getTerminal(sessionId: string): TermEntry {
  const existing = entries.get(sessionId);
  if (existing) return existing;
  ensureListener();

  const s = useSettings.getState().values;
  const term = new Terminal({
    fontFamily: `"${s["terminal.fontFamily"]}", "Geist Mono Variable", "Cascadia Mono", Consolas, monospace`,
    fontSize: s["terminal.fontSize"],
    lineHeight: 1.25,
    cursorStyle: s["terminal.cursorStyle"],
    cursorBlink: s["terminal.cursorBlink"],
    scrollback: s["terminal.scrollback"],
    allowProposedApi: true,
    convertEol: false,
    macOptionIsMeta: true,
    theme: terminalTheme(),
  });
  const fit = new FitAddon();
  const search = new SearchAddon();
  term.loadAddon(fit);
  term.loadAddon(search);
  term.loadAddon(new WebLinksAddon((e, uri) => {
    e.preventDefault();
    void api.openUrl(uri).catch(() => {});
  }));
  // Image paths in the output (screenshots, assets) open in ORBIT's image viewer.
  term.registerLinkProvider({
    provideLinks(y, callback) {
      const line = term.buffer.active.getLine(y - 1)?.translateToString(true) ?? "";
      const re = /(?:[A-Za-z]:[\\/][^"<>|?*\n]*?|[^\s"'`()<>|,]+)\.(?:png|jpe?g|gif|webp|bmp|svg|avif)\b/gi;
      const links: ILink[] = [];
      for (const m of line.matchAll(re)) {
        const text = m[0];
        const x = (m.index ?? 0) + 1;
        links.push({
          range: { start: { x, y }, end: { x: x + text.length - 1, y } },
          text,
          decorations: { underline: true, pointerCursor: true },
          activate: () => useUI.setState({ imageView: { sessionId, path: text, list: [text] } }),
        });
      }
      callback(links.length ? links : undefined);
    },
  });

  const host = document.createElement("div");
  host.style.width = "100%";
  host.style.height = "100%";
  term.open(host);
  smoothWheel(term, host);
  // A pasted image is saved as a file and its path pasted: agents like
  // Claude Code attach an image whose path is pasted.
  host.addEventListener(
    "paste",
    (e) => {
      const img = pastedImage(e);
      if (!img) return;
      e.preventDefault();
      e.stopPropagation();
      void img.then((path) => term.paste(path + " ")).catch(() => {});
    },
    true,
  );

  // Clipboard: Ctrl/Cmd+C copies a selection (otherwise sends ^C to the agent),
  // Ctrl/Cmd+V and Ctrl+Shift+V paste.
  term.attachCustomKeyEventHandler((ev) => {
    if (ev.type !== "keydown") return true;
    const mod = ev.ctrlKey || ev.metaKey;
    const k = ev.key.toLowerCase();
    if (mod && k === "c" && term.hasSelection()) {
      void copySelection(term);
      term.clearSelection();
      return false;
    }
    // Paste: leave it to the browser's paste event (text below, images in
    // the listener on the host), so screenshots paste too.
    if (mod && k === "v") return false;
    // Let ORBIT's global shortcuts through.
    if (mod && ["k", "f", "b", "i"].includes(k)) return false;
    return true;
  });

  term.onData((data) => {
    if (!runtime.isDesktop) return;
    void api.write(sessionId, data).catch(() => {});
  });
  term.onResize(({ cols, rows }) => {
    if (!runtime.isDesktop) return;
    void api.resize(sessionId, cols, rows).catch(() => {});
  });

  const entry: TermEntry = { id: sessionId, term, fit, search, host, seq: 0, ready: Promise.resolve(), live: false };
  entry.ready = api
    .output(sessionId)
    .then(({ data, seq, live }) => {
      if (data) term.write(data);
      entry.seq = seq;
      entry.live = live;
      if (!live && data) term.write(`${RESET_MODES}\r\n\x1b[2m── ${tr("end of saved output")} ──\x1b[0m\r\n`);
    })
    .catch((e) => term.write(`\x1b[31m${String(e)}\x1b[0m\r\n`));
  entries.set(sessionId, entry);
  return entry;
}

/**
 * Tell the agent the terminal's real size. A (re)started agent gets an
 * estimated size; xterm only reports changes, so without this an agent could
 * keep drawing at the wrong width (lines ending early, text written over text).
 */
export function syncSize(sessionId: string) {
  const e = entries.get(sessionId);
  if (!e || !runtime.isDesktop || !e.term.element?.isConnected) return;
  void api.resize(sessionId, e.term.cols, e.term.rows).catch(() => {});
}

/** Reset a terminal before a session is relaunched in it. */
export function resetTerminal(sessionId: string) {
  const e = entries.get(sessionId);
  if (!e) return;
  e.seq = 0;
  e.live = true;
  e.term.write(`${RESET_MODES}\r\n\x1b[2m── ${tr("session restarted")} ──\x1b[0m\r\n`);
}

export function disposeTerminal(sessionId: string) {
  const e = entries.get(sessionId);
  if (!e) return;
  e.term.dispose();
  entries.delete(sessionId);
}

/** Apply theme / settings changes to every open terminal. */
export function refreshTerminals() {
  const s = useSettings.getState().values;
  for (const e of entries.values()) {
    e.term.options.theme = terminalTheme();
    e.term.options.fontSize = s["terminal.fontSize"];
    e.term.options.cursorStyle = s["terminal.cursorStyle"];
    e.term.options.cursorBlink = s["terminal.cursorBlink"];
    e.term.options.scrollback = s["terminal.scrollback"];
    e.term.options.fontFamily = `"${s["terminal.fontFamily"]}", "Geist Mono Variable", Consolas, monospace`;
    try {
      e.fit.fit();
    } catch {
      /* not attached */
    }
  }
}
