"use client";

import type { ComponentProps, CSSProperties, ReactNode } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Scribble } from "@/Component/Loader";

export const TooltipProvider = Tooltip.Provider;

export function IconButton({
  label,
  shortcut,
  side = "top",
  active = false,
  className,
  children,
  ...props
}: Omit<ComponentProps<"button">, "aria-label"> & {
  label: string;
  shortcut?: string;
  side?: "top" | "bottom" | "left" | "right";
  active?: boolean;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            "canvas-press flex size-9 shrink-0 items-center justify-center text-(--ink) disabled:pointer-events-none disabled:opacity-35",
            active
              ? "bg-(--ink) text-(--panel)"
              : "[@media(hover:hover)]:hover:bg-(--ink)/10",
            className,
          )}
          {...props}
        >
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={8}
          collisionPadding={8}
          className="canvas-tip pointer-events-none z-[90] flex items-center gap-2 bg-(--ink) px-2.5 py-1.5 text-xs font-bold text-(--paper)"
        >
          {label}
          {shortcut && <Key>{shortcut}</Key>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-block min-w-5 border border-current px-1 text-center font-sans text-[11px] opacity-70">
      {children}
    </kbd>
  );
}

export function Button({
  tone = "default",
  className,
  ...props
}: ComponentProps<"button"> & { tone?: "default" | "primary" | "danger" }) {
  return (
    <button
      type="button"
      className={cn(
        "canvas-press inline-flex h-10 items-center justify-center gap-1.5 px-3.5 text-sm font-bold disabled:pointer-events-none disabled:opacity-40",
        tone === "primary" && "bg-(--ink) text-(--panel)",
        tone === "default" &&
          "border-2 border-(--line) text-(--ink) hover:bg-(--ink)/8",
        tone === "danger" && "border-2 border-(--danger) text-(--danger)",
        className,
      )}
      {...props}
    />
  );
}

/** A floating side panel. It never covers the canvas with a backdrop. */
export function Panel({
  title,
  onClose,
  from,
  className,
  plain = false,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  from: string;
  className?: string;
  /** Without a line under the title. */
  plain?: boolean;
  /** Always in view, below what scrolls. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      style={{ "--from": from } as CSSProperties}
      className={cn(
        "canvas-panel canvas-pop canvas-sheet fixed z-40 flex flex-col overflow-hidden",
        className,
        // On phones every panel is a sheet from the bottom.
        "max-md:inset-x-0! max-md:top-auto! max-md:bottom-0! max-md:z-50 max-md:max-h-[70dvh]! max-md:w-full! max-md:max-w-full! max-md:border-x-0 max-md:border-b-0",
      )}
    >
      <header
        className={cn(
          "flex items-center justify-between py-2 pr-2 pl-4",
          !plain && "border-b-2 border-(--soft)",
        )}
      >
        <h2 className="text-lg font-bold tracking-[-0.03em]">{title}</h2>
        <IconButton
          label="Close"
          side="bottom"
          className="size-7"
          onClick={onClose}
        >
          <X size={16} />
        </IconButton>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-4">
        {children}
      </div>
      {footer && (
        <div className="shrink-0 border-t-2 border-(--soft) p-4">{footer}</div>
      )}
    </section>
  );
}

export function Choices<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string; content: ReactNode }>;
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex border-2 border-(--line)">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-label={option.label}
          title={option.label}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "canvas-press flex h-9 flex-1 items-center justify-center text-[13px] font-bold",
            option.value === value
              ? "bg-(--mark) text-(--on-mark)"
              : "text-(--ink) hover:bg-(--ink)/8",
          )}
        >
          {option.content}
        </button>
      ))}
    </div>
  );
}

/** A small bar for something that goes on, or waits, without its panel. */
export function StatusBar({
  busy,
  highlight,
  onShow,
  onDiscard,
  children,
}: {
  busy?: boolean;
  highlight?: boolean;
  onShow: () => void;
  onDiscard?: () => void;
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      className="canvas-panel canvas-pop pointer-events-auto flex items-center gap-2 py-1.5 pr-1.5 pl-3 text-sm font-bold whitespace-nowrap"
    >
      {busy && <Scribble size={15} />}
      {children}
      <Button tone={highlight ? "primary" : "default"} onClick={onShow}>
        Show
      </Button>
      {onDiscard && <Button onClick={onDiscard}>Discard</Button>}
    </div>
  );
}
