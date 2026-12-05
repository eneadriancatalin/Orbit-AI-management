import type { CSSProperties, ReactNode } from "react";

/**
 * Minimal ANSI SGR → React renderer for short read-only previews
 * (inspector, activity). The interactive terminal uses xterm.js instead.
 */
const FG: Record<number, string> = {
  30: "#4d4d4d", 31: "#ff6166", 32: "#62c073", 33: "#f2a20d", 34: "#47a8ff", 35: "#bf7af0", 36: "#0ac7b4", 37: "#ededed",
  90: "#878787", 91: "#ff8589", 92: "#7fd88f", 93: "#ffc53d", 94: "#70b8ff", 95: "#d09cf7", 96: "#3dd9c6", 97: "#ffffff",
};

// eslint-disable-next-line no-control-regex
const SGR = /\x1b\[([0-9;]*)m/g;

export function ansiToReact(input: string): ReactNode[] {
  const out: ReactNode[] = [];
  let style: CSSProperties = {};
  let last = 0;
  let key = 0;
  for (const m of input.matchAll(SGR)) {
    if (m.index! > last) out.push(<span key={key++} style={style}>{input.slice(last, m.index)}</span>);
    const codes = m[1] === "" ? [0] : m[1].split(";").map(Number);
    style = { ...style };
    for (const c of codes) {
      if (c === 0) style = {};
      else if (c === 1) style.fontWeight = 600;
      else if (c === 2) style.opacity = 0.6;
      else if (c === 3) style.fontStyle = "italic";
      else if (c === 4) style.textDecoration = "underline";
      else if (c === 22) { delete style.fontWeight; delete style.opacity; }
      else if (c === 39) delete style.color;
      else if (FG[c]) style.color = FG[c];
    }
    last = m.index! + m[0].length;
  }
  if (last < input.length) out.push(<span key={key++} style={style}>{input.slice(last)}</span>);
  return out;
}
