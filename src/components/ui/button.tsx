import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "tertiary" | "error" | "ghost";
type Size = "tiny" | "small" | "medium";

const variants: Record<Variant, string> = {
  primary: "bg-gray-1000 text-bg-100 hover:bg-[color-mix(in_srgb,var(--ds-gray-1000)_86%,transparent)]",
  secondary: "bg-bg-100 text-gray-1000 shadow-border hover:bg-gray-100",
  tertiary: "bg-transparent text-gray-1000 hover:bg-gray-a100",
  ghost: "bg-transparent text-gray-900 hover:text-gray-1000 hover:bg-gray-a100",
  error: "bg-red-700 text-white hover:bg-red-600",
};

const sizes: Record<Size, string> = {
  tiny: "h-6 px-1.5 gap-1 text-button-12 rounded-md",
  small: "h-8 px-2.5 gap-1.5 text-button-14 rounded-md",
  medium: "h-10 px-3.5 gap-2 text-button-14 rounded-md",
};

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "prefix"> {
  variant?: Variant;
  size?: Size;
  prefix?: ReactNode;
  suffix?: ReactNode;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "small", prefix, suffix, loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,color,box-shadow] duration-150",
        "disabled:pointer-events-none disabled:opacity-50",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner /> : prefix}
      {children}
      {suffix}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: "tiny" | "small" | "medium";
  variant?: Variant;
  active?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { size = "small", variant = "ghost", active, className, ...rest },
  ref,
) {
  const dim = size === "tiny" ? "size-6" : size === "small" ? "size-8" : "size-10";
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md transition-colors duration-150 disabled:opacity-50",
        variants[variant],
        dim,
        active && "bg-gray-a200 text-gray-1000",
        className,
      )}
      {...rest}
    />
  );
});

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn("size-3.5 animate-spin", className)} viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeOpacity=".25" strokeWidth="2" />
      <path d="M14.5 8A6.5 6.5 0 0 0 8 1.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
