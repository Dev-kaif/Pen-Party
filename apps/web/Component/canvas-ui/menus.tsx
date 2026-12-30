"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { CanvasCommand } from "../canvas Logic/types";
import { cn } from "@/lib/utils";
import { Key } from "./controls";
import { ChevronRight, X } from "lucide-react";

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
  hint?: string;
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

const SHORTCUTS: Array<[string, Array<[string, string]>]> = [
  [
    "Tools",
    [
      ["Select", "V"],
      ["Move around", "H"],
      ["Pen", "P"],
      ["Rectangle", "R"],
      ["Ellipse", "O"],
      ["Triangle", "Y"],
      ["Line", "L"],
      ["Arrow", "A"],
      ["Text", "T"],
      ["Eraser", "E"],
      ["Cut parts of strokes", "X"],
      ["Math", "M"],
      ["Keep tool active", "Q"],
    ],
  ],
  [
    "View",
    [
      ["Move around", "Space + drag"],
      ["Zoom", "⌘ + scroll"],
      ["Zoom to 100%", "⌘0"],
      ["Fit drawing", "⇧1"],
      ["Fit selection", "⇧2"],
    ],
  ],
  [
    "Edit",
    [
      ["Undo", "⌘Z"],
      ["Redo", "⇧⌘Z"],
      ["Copy, cut, paste", "⌘C ⌘X ⌘V"],
      ["Duplicate", "⌘D"],
      ["Drag a copy", "Alt + drag"],
      ["Select all", "⌘A"],
      ["Group", "⌘G"],
      ["Ungroup", "⇧⌘G"],
      ["Bring forward", "⌘]"],
      ["Send backward", "⌘["],
      ["Nudge", "Arrow keys"],
      ["Nudge further", "⇧ + arrows"],
    ],
  ],
  [
    "While drawing",
    [
      ["Square, circle, snapped angle", "⇧"],
      ["Draw from the center", "Alt"],
      ["Arrow without attaching", "⌘"],
      ["Bend a line or arrow", "Drag its middle"],
      ["Make it straight again", "Double-click its middle"],
      ["Edit text", "Double-click"],
      ["Cancel", "Esc"],
    ],
  ],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    if (!node.open) node.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="canvas-panel m-auto max-h-[85dvh] w-[min(680px,calc(100vw-2rem))] overflow-y-auto rounded-2xl p-0 text-zinc-100 backdrop:bg-black/60"
    >
      <div className="p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">Keyboard shortcuts</h2>
          <button
            type="button"
            aria-label="Close"
            className="canvas-press rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="gap-10 sm:columns-2">
          {SHORTCUTS.map(([title, rows]) => (
            <section key={title} className="mb-5 break-inside-avoid">
              <h3 className="mb-1.5 text-xs font-medium text-zinc-500">
                {title}
              </h3>
              <dl className="space-y-1.5 text-[13px]">
                {rows.map(([label, key]) => (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-zinc-300">{label}</dt>
                    <dd className="shrink-0">
                      <Key>{key}</Key>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
