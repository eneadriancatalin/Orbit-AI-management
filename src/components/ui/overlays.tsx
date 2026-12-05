/**
 * Overlay primitives (Tooltip, Menu, ContextMenu, Dialog) — Radix behaviour,
 * Geist styling (menu material: 12px radius, hairline border, layered shadow).
 */
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import * as ContextPrimitive from "@radix-ui/react-context-menu";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Kbd } from "./primitives";

/* ---------------- Tooltip ---------------- */

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({
  content,
  children,
  side = "top",
  shortcut,
}: {
  content: ReactNode;
  children: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  shortcut?: string;
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="z-50 flex animate-fade-in items-center gap-2 rounded-md bg-gray-1000 px-2 py-1 text-label-12 font-medium text-bg-100"
        >
          {content}
          {shortcut && <span className="text-gray-600">{shortcut}</span>}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/* ---------------- Menu (dropdown) ---------------- */

const menuContent =
  "z-50 min-w-[200px] animate-pop-in overflow-hidden rounded-xl bg-bg-100 p-1 shadow-menu outline-none";
const menuItem =
  "relative flex h-9 cursor-default select-none items-center gap-2 rounded-md px-2 text-label-14 text-gray-1000 outline-none data-[highlighted]:bg-gray-a100 data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:text-gray-900";

export const Menu = DropdownPrimitive.Root;
export const MenuTrigger = DropdownPrimitive.Trigger;

export function MenuContent({ children, align = "start", className }: { children: ReactNode; align?: "start" | "end" | "center"; className?: string }) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content align={align} sideOffset={6} className={cn(menuContent, className)}>
        {children}
      </DropdownPrimitive.Content>
    </DropdownPrimitive.Portal>
  );
}

export function MenuItem({
  children,
  onSelect,
  icon,
  shortcut,
  danger,
  disabled,
}: {
  children: ReactNode;
  onSelect?: () => void;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <DropdownPrimitive.Item disabled={disabled} onSelect={onSelect} className={cn(menuItem, danger && "text-red-900 [&_svg]:text-red-900")}>
      {icon}
      <span className="flex-1 truncate">{children}</span>
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </DropdownPrimitive.Item>
  );
}

export function MenuCheckItem({ children, checked, onSelect }: { children: ReactNode; checked: boolean; onSelect: () => void }) {
  return (
    <DropdownPrimitive.Item onSelect={(e) => { e.preventDefault(); onSelect(); }} className={menuItem}>
      <span className="flex-1">{children}</span>
      {checked && <Check />}
    </DropdownPrimitive.Item>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DropdownPrimitive.Label className="px-2 pb-1 pt-2 text-label-12 text-gray-900">{children}</DropdownPrimitive.Label>;
}

export function MenuSeparator() {
  return <DropdownPrimitive.Separator className="mx-1 my-1 h-px bg-gray-a400" />;
}

/* ---------------- Context menu ---------------- */

export const ContextMenu = ContextPrimitive.Root;
export const ContextMenuTrigger = ContextPrimitive.Trigger;

export function ContextMenuContent({ children }: { children: ReactNode }) {
  return (
    <ContextPrimitive.Portal>
      <ContextPrimitive.Content className={menuContent}>{children}</ContextPrimitive.Content>
    </ContextPrimitive.Portal>
  );
}

export function ContextMenuItem({
  children,
  onSelect,
  icon,
  danger,
  disabled,
  shortcut,
}: {
  children: ReactNode;
  onSelect?: () => void;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  shortcut?: string;
}) {
  return (
    <ContextPrimitive.Item disabled={disabled} onSelect={onSelect} className={cn(menuItem, danger && "text-red-900 [&_svg]:text-red-900")}>
      {icon}
      <span className="flex-1 truncate">{children}</span>
      {shortcut && <Kbd>{shortcut}</Kbd>}
    </ContextPrimitive.Item>
  );
}

export function ContextMenuSeparator() {
  return <ContextPrimitive.Separator className="mx-1 my-1 h-px bg-gray-a400" />;
}

/* ---------------- Dialog (Geist modal) ---------------- */

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = 520,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/50" />
        <DialogPrimitive.Content
          style={{ width }}
          className="fixed left-1/2 top-[12vh] z-50 max-w-[calc(100vw-32px)] -translate-x-1/2 animate-pop-in overflow-hidden rounded-xl bg-bg-100 shadow-modal outline-none"
        >
          <div className="px-6 pb-2 pt-6">
            <DialogPrimitive.Title className="text-heading-20">{title}</DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="mt-1 text-copy-14 text-gray-900">{description}</DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{String(title)}</DialogPrimitive.Description>
            )}
          </div>
          <div className="px-6 py-4">{children}</div>
          {footer && (
            <div className="flex items-center justify-between gap-2 border-t border-gray-a400 bg-bg-200 px-6 py-4">{footer}</div>
          )}
          <DialogPrimitive.Close className="absolute right-4 top-4 flex size-8 items-center justify-center rounded-md text-gray-900 hover:bg-gray-a100 hover:text-gray-1000">
            <X className="size-4" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
