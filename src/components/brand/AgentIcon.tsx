import type { AgentProvider } from "@/types/domain";
import { cn } from "@/lib/cn";

/**
 * Neutral provider glyphs. ORBIT deliberately does not ship third-party
 * logos; each provider gets a monogram tinted from the Geist accent scale.
 */
const meta: Record<AgentProvider, { glyph: string; tint: string }> = {
  "claude-code": { glyph: "C", tint: "var(--ds-amber-900)" },
  codex: { glyph: "Cx", tint: "var(--ds-gray-1000)" },
  gemini: { glyph: "G", tint: "var(--ds-blue-900)" },
  opencode: { glyph: "OC", tint: "var(--ds-teal-900)" },
  custom: { glyph: "›_", tint: "var(--ds-purple-900)" },
};

export function AgentIcon({ provider, size = 20, className }: { provider: AgentProvider; size?: number; className?: string }) {
  const m = meta[provider];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-md font-mono font-semibold leading-none", className)}
      style={{
        width: size,
        height: size,
        fontSize: m.glyph.length > 1 ? size * 0.42 : size * 0.55,
        color: m.tint,
        background: `color-mix(in srgb, ${m.tint} 12%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${m.tint} 22%, transparent)`,
      }}
    >
      {m.glyph}
    </span>
  );
}
