"use client";

import { useEffect, type CSSProperties, type ReactNode } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { CanvasCommand } from "../canvas Logic/types";
import { cn } from "@/lib/utils";
import { ChevronRight } from "lucide-react";

export const menuItemClass =
  "flex w-full cursor-default select-none items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-zinc-200 outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 disabled:pointer-events-none disabled:opacity-40 hover:bg-white/10 focus:bg-white/10";

export function MenuItem({
  icon,
  children,
  hint,
  danger,
  ...props
}: Dropdown.DropdownMenuItemProps & {
  icon?: ReactNode;
  hint?: ReactNode;
  danger?: boolean;
}) {
  return (
    <Dropdown.Item
      className={cn(menuItemClass, danger && "text-red-300")}
      {...props}
    >
      {icon && <span className="text-zinc-400">{icon}</span>}
      <span className="flex-1">{children}</span>
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </Dropdown.Item>
  );
}

const popStyle = {
  "--from": "var(--radix-dropdown-menu-content-transform-origin)",
} as CSSProperties;

/** A row that opens more choices next to it. */
function Submenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Dropdown.Sub>
      <Dropdown.SubTrigger
        className={cn(menuItemClass, "data-[state=open]:bg-white/10")}
      >
        <span className="flex-1">{label}</span>
        <ChevronRight size={14} className="text-zinc-500" />
      </Dropdown.SubTrigger>
      <Dropdown.Portal>
        <Dropdown.SubContent
          sideOffset={6}
          alignOffset={-4}
          collisionPadding={8}
          style={popStyle}
          className="canvas-panel canvas-pop z-[61] min-w-44 rounded-xl p-1"
        >
          {children}
        </Dropdown.SubContent>
      </Dropdown.Portal>
    </Dropdown.Sub>
  );
}

const Divider = () => (
  <Dropdown.Separator className="mx-2 my-1 h-px bg-white/[0.07]" />
);

/** The right-click menu. It only lists what can be done with what was clicked. */
export function ContextMenu({
  position,
  selectionCount,
  grouped,
  readOnly,
  onCommand,
  onExport,
  onFit,
  onClose,
}: {
  position: { x: number; y: number };
  selectionCount: number;
  grouped: boolean;
  readOnly: boolean;
  onCommand: (command: CanvasCommand) => void;
  onExport: (format: "png" | "svg") => void;
  onFit: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    // The menu would no longer be next to what was clicked.
    window.addEventListener("wheel", onClose, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("wheel", onClose, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const selected = selectionCount > 0;
  const command = (name: CanvasCommand, label: string, hint: string) => (
    <MenuItem
      hint={hint}
      danger={name === "delete"}
      onSelect={() => onCommand(name)}
    >
      {label}
    </MenuItem>
  );
  return (
    <Dropdown.Root
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dropdown.Trigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed"
          style={{ left: position.x, top: position.y }}
        />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="start"
          sideOffset={2}
          collisionPadding={8}
          aria-label="Canvas actions"
          aria-labelledby={undefined}
          style={popStyle}
          className="canvas-panel canvas-pop z-[60] w-52 rounded-xl p-1"
          onContextMenu={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          {selected && !readOnly && command("cut", "Cut", "⌘X")}
          {selected && command("copy", "Copy", "⌘C")}
          {!readOnly && command("paste", "Paste", "⌘V")}
          {selected && !readOnly && command("duplicate", "Duplicate", "⌘D")}
          {!selected && command("select-all", "Select all", "⌘A")}
          {(selected || !readOnly) && <Divider />}
          {selected && !readOnly && (
            <>
              <Submenu label="Layer">
                {command("front", "Bring to front", "⇧⌘]")}
                {command("forward", "Bring forward", "⌘]")}
                {command("backward", "Send backward", "⌘[")}
                {command("back", "Send to back", "⇧⌘[")}
              </Submenu>
              {grouped
                ? command("ungroup", "Ungroup", "⇧⌘G")
                : selectionCount > 1 && command("group", "Group", "⌘G")}
            </>
          )}
          {!selected && (
            <MenuItem hint="⇧1" onSelect={onFit}>
              Fit drawing
            </MenuItem>
          )}
          <Submenu label={selected ? "Export selection" : "Export canvas"}>
            <MenuItem onSelect={() => onExport("png")}>PNG image</MenuItem>
            <MenuItem onSelect={() => onExport("svg")}>SVG file</MenuItem>
          </Submenu>
          {selected && !readOnly && (
            <>
              <Divider />
              {command("delete", "Delete", "⌫")}
            </>
          )}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
