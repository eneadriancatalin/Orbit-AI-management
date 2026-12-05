import { cn } from "@/lib/cn";

/**
 * ORBIT mark — a core, an orbit ring, and a satellite breaking the ring at
 * 45°. Drawn with currentColor so it adapts to the theme.
 */
export function OrbitMark({ className, animated }: { className?: string; animated?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("size-5", className)} aria-label="ORBIT">
      <circle cx="12" cy="12" r="7.25" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="2.4" fill="currentColor" />
      <g className={animated ? "origin-center animate-[spin_12s_linear_infinite]" : undefined} style={{ transformOrigin: "12px 12px" }}>
        <circle cx="17.13" cy="6.87" r="2.35" fill="var(--ds-background-100)" stroke="currentColor" strokeWidth="1.6" />
      </g>
    </svg>
  );
}

export function OrbitWordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2 text-gray-1000", className)}>
      <OrbitMark />
      <span className="text-[13px] font-semibold tracking-[0.18em]">ORBIT</span>
    </div>
  );
}
