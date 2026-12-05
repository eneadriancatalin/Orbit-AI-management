import { forwardRef, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/* ---------------- Badge ---------------- */

export type BadgeTone = "gray" | "blue" | "green" | "amber" | "red" | "purple" | "teal";

const badgeTones: Record<BadgeTone, string> = {
  gray: "bg-gray-a200 text-gray-1000",
  blue: "bg-blue-200 text-blue-900",
  green: "bg-green-200 text-green-900",
  amber: "bg-amber-200 text-amber-900",
  red: "bg-red-200 text-red-900",
  purple: "bg-[color-mix(in_srgb,var(--ds-purple-700)_18%,transparent)] text-purple-900",
  teal: "bg-[color-mix(in_srgb,var(--ds-teal-700)_18%,transparent)] text-teal-900",
};

export function Badge({
  tone = "gray",
  size = "sm",
  className,
  children,
  icon,
}: {
  tone?: BadgeTone;
  size?: "sm" | "md";
  className?: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full font-medium",
        size === "sm" ? "h-5 px-1.5 text-[11px]" : "h-6 px-2.5 text-label-12 font-medium",
        badgeTones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/* ---------------- Kbd ---------------- */

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-gray-a100 px-1 font-sans text-[11px] text-gray-900 shadow-border",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/* ---------------- Input ---------------- */

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "prefix" | "size"> {
  prefix?: ReactNode;
  suffix?: ReactNode;
  size?: "small" | "medium";
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { prefix, suffix, size = "small", className, wrapperClassName, ...rest },
  ref,
) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md bg-bg-100 px-2.5 text-gray-1000 shadow-border transition-shadow",
        "focus-within:shadow-focus hover:shadow-[0_0_0_1px_var(--ds-gray-alpha-500)]",
        size === "small" ? "h-8" : "h-10",
        wrapperClassName,
      )}
    >
      {prefix && <span className="flex shrink-0 text-gray-700">{prefix}</span>}
      <input
        ref={ref}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent text-label-14 outline-none placeholder:text-gray-700",
          className,
        )}
        {...rest}
      />
      {suffix && <span className="flex shrink-0 text-gray-700">{suffix}</span>}
    </div>
  );
});

export function Textarea({ className, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "w-full resize-none rounded-md bg-bg-100 px-2.5 py-2 text-label-14 text-gray-1000 shadow-border outline-none transition-shadow placeholder:text-gray-700 focus:shadow-focus",
        className,
      )}
      {...rest}
    />
  );
}

/* ---------------- Separator ---------------- */

export function Separator({ vertical, className }: { vertical?: boolean; className?: string }) {
  return <div className={cn("shrink-0 bg-gray-a400", vertical ? "h-4 w-px" : "h-px w-full", className)} />;
}

/* ---------------- Segmented control (Geist "Switch"/Toggle group) ---------------- */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "small",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label?: ReactNode; icon?: ReactNode; title?: string }[];
  size?: "tiny" | "small";
}) {
  return (
    <div className={cn("inline-flex items-center rounded-md bg-gray-100 p-0.5 shadow-border", size === "tiny" ? "h-7" : "h-8")}>
      {options.map((o) => (
        <button
          key={o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-full items-center justify-center gap-1.5 rounded-[5px] px-2 text-button-12 transition-colors",
            value === o.value
              ? "bg-bg-100 text-gray-1000 shadow-[0_0_0_1px_var(--ds-gray-alpha-400),var(--ds-shadow-small)]"
              : "text-gray-900 hover:text-gray-1000",
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Toggle switch ---------------- */

export function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-8 shrink-0 items-center rounded-full transition-colors disabled:opacity-50",
        checked ? "bg-gray-1000" : "bg-gray-400 shadow-border",
      )}
    >
      <span
        className={cn(
          "inline-block size-4 rounded-full bg-bg-100 shadow-small transition-transform duration-150",
          checked ? "translate-x-3.5" : "translate-x-0.5",
        )}
      />
    </button>
  );
}

/* ---------------- Card / Panel ---------------- */

export const Card = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function Card({ className, ...rest }, ref) {
  return <div ref={ref} className={cn("rounded-lg bg-bg-100 shadow-border", className)} {...rest} />;
});

/* ---------------- Empty state ---------------- */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {icon && (
        <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-bg-100 text-gray-900 shadow-border">{icon}</div>
      )}
      <div className="text-heading-14">{title}</div>
      {description && <div className="mt-1 max-w-sm text-copy-13 text-gray-900">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
