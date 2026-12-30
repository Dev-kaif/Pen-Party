"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CanvasCommand } from "../canvas Logic/types";
import { cn } from "@/lib/utils";
import { Key } from "./controls";
import { X } from "lucide-react";

export const menuItemClass =
  "flex w-full cursor-default select-none items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-zinc-200 outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 disabled:pointer-events-none disabled:opacity-40 hover:bg-white/10 focus:bg-white/10";

export function ContextMenu({
  position,
  selectionCount,
  grouped,
  readOnly,
  onCommand,
  onFit,
  onClose,
}: {
  position: { x: number; y: number };
  selectionCount: number;
  grouped: boolean;
  readOnly: boolean;
  onCommand: (command: CanvasCommand) => void;
  onFit: () => void;
  onClose: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(position);
  useLayoutEffect(() => {
    const { offsetWidth, offsetHeight } = menu.current!;
    setPlace({
      x: Math.min(position.x, window.innerWidth - offsetWidth - 8),
      y: Math.min(position.y, window.innerHeight - offsetHeight - 8),
    });
    menu.current!.focus();
  }, [position]);
  useEffect(() => {
    const close = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("wheel", close, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("wheel", close, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const has = selectionCount > 0;
  const items: Array<[CanvasCommand, string, string, boolean] | null> = [
    ["cut", "Cut", "⌘X", has && !readOnly],
    ["copy", "Copy", "⌘C", has],
    ["paste", "Paste", "⌘V", !readOnly],
    ["duplicate", "Duplicate", "⌘D", has && !readOnly],
    null,
    ["front", "Bring to front", "⇧⌘]", has && !readOnly],
    ["back", "Send to back", "⇧⌘[", has && !readOnly],
    grouped
      ? ["ungroup", "Ungroup", "⇧⌘G", !readOnly]
      : ["group", "Group", "⌘G", selectionCount > 1 && !readOnly],
    null,
    ["select-all", "Select all", "⌘A", true],
    ["delete", "Delete", "⌫", has && !readOnly],
  ];
  return (
    <div
      ref={menu}
      role="menu"
      tabIndex={-1}
      aria-label="Canvas actions"
      style={{ left: place.x, top: place.y }}
      className="canvas-panel fixed z-[60] w-52 rounded-xl p-1 outline-none"
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const buttons = [
          ...menu.current!.querySelectorAll<HTMLButtonElement>(
            "button:not(:disabled)",
          ),
        ];
        const index = buttons.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        const step = event.key === "ArrowDown" ? 1 : index < 0 ? 0 : -1;
        buttons.at((index + step) % buttons.length)?.focus();
      }}
    >
      {items.map((item, index) =>
        item ? (
          <button
            key={item[0]}
            type="button"
            role="menuitem"
            disabled={!item[3]}
            className={cn(
              menuItemClass,
              "justify-between",
              item[0] === "delete" && "text-red-300",
            )}
            onClick={() => {
              onCommand(item[0]);
              onClose();
            }}
          >
            {item[1]}
            <span className="text-xs text-zinc-500">{item[2]}</span>
          </button>
        ) : (
          <hr key={index} className="mx-2 my-1 border-white/[0.07]" />
        ),
      )}
      <button
        type="button"
        role="menuitem"
        className={cn(menuItemClass, "justify-between")}
        onClick={() => {
          onFit();
          onClose();
        }}
      >
        Fit drawing <span className="text-xs text-zinc-500">⇧1</span>
      </button>
    </div>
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
