"use client";

import type { ComponentProps, CSSProperties, ReactNode } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { LoaderCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";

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
            "canvas-press flex size-9 shrink-0 items-center justify-center rounded-lg text-zinc-300 disabled:pointer-events-none disabled:opacity-30",
            active
              ? "bg-indigo-500 text-white"
              : "[@media(hover:hover)]:hover:bg-white/10 [@media(hover:hover)]:hover:text-white",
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
          className="pointer-events-none z-[90] flex items-center gap-2 rounded-lg border border-white/10 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-100 shadow-lg"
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
    <kbd className="inline-block min-w-5 rounded bg-white/10 px-1.5 py-px text-center font-sans text-[11px] text-zinc-300">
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
        "canvas-press inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-medium disabled:pointer-events-none disabled:opacity-40",
        tone === "primary" && "bg-indigo-500 text-white hover:bg-indigo-400",
        tone === "default" &&
          "bg-white/[0.07] text-zinc-200 hover:bg-white/[0.13]",
        tone === "danger" && "bg-red-500/15 text-red-300 hover:bg-red-500/25",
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
  children,
}: {
  title: string;
  onClose: () => void;
  from: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      style={{ "--from": from } as CSSProperties}
      className={cn(
        "canvas-panel canvas-pop fixed z-40 flex flex-col overflow-hidden rounded-xl text-zinc-100",
        className,
      )}
    >
      <header className="flex items-center justify-between border-b border-white/[0.07] py-2 pl-4 pr-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <IconButton
          label="Close"
          side="bottom"
          className="size-7"
          onClick={onClose}
        >
          <X size={16} />
        </IconButton>
      </header>
      <div className="overflow-y-auto overscroll-contain p-4">{children}</div>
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
    <div className="flex gap-1 rounded-lg bg-black/30 p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-label={option.label}
          title={option.label}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "canvas-press flex h-7 flex-1 items-center justify-center rounded-md text-xs font-medium",
            option.value === value
              ? "bg-white/15 text-white"
              : "text-zinc-400 hover:text-white",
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
      className="canvas-panel canvas-pop pointer-events-auto flex items-center gap-2 whitespace-nowrap rounded-xl py-1.5 pl-3 pr-1.5 text-[13px] text-zinc-200"
    >
      {busy && <LoaderCircle size={14} className="animate-spin" />}
      {children}
      <Button tone={highlight ? "primary" : "default"} onClick={onShow}>
        Show
      </Button>
      {onDiscard && <Button onClick={onDiscard}>Discard</Button>}
    </div>
  );
}
