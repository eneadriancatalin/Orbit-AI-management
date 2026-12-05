import type { SessionStatus } from "@/types/domain";
import { cn } from "@/lib/cn";
import { Badge, type BadgeTone } from "./primitives";
import { useT } from "@/lib/i18n";

/** Single source of truth for status semantics across ORBIT. */
export const STATUS: Record<SessionStatus, { label: string; tone: BadgeTone; dot: string; text: string }> = {
  running: { label: "Running", tone: "green", dot: "bg-green-700", text: "text-green-900" },
  waiting: { label: "Needs input", tone: "amber", dot: "bg-amber-700", text: "text-amber-900" },
  error: { label: "Error", tone: "red", dot: "bg-red-700", text: "text-red-900" },
  completed: { label: "Completed", tone: "gray", dot: "bg-gray-1000", text: "text-gray-1000" },
  stopped: { label: "Stopped", tone: "gray", dot: "bg-gray-600", text: "text-gray-900" },
  // The agent finished its turn and is ready for the next message.
  idle: { label: "Ready", tone: "blue", dot: "bg-blue-700", text: "text-blue-900" },
};

export function StatusDot({ status, className }: { status: SessionStatus; className?: string }) {
  const live = status === "running" || status === "waiting";
  return (
    <span
      className={cn(
        "relative inline-block size-2 shrink-0 rounded-full",
        STATUS[status].dot,
        live && "animate-pulse-dot",
        STATUS[status].text,
        className,
      )}
    />
  );
}

export function StatusBadge({ status }: { status: SessionStatus }) {
  const t = useT();
  return (
    <Badge tone={STATUS[status].tone} icon={<StatusDot status={status} className="size-1.5" />}>
      {t(STATUS[status].label)}
    </Badge>
  );
}
