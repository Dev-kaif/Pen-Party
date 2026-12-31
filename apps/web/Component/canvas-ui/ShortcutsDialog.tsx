"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Sigma, X } from "lucide-react";
import { Choices, Key } from "./controls";
import { TOOL_GROUPS } from "./Toolbar";

const TOOLS = [
  ...TOOL_GROUPS.flat(),
  { label: "Math", shortcut: "M", Icon: Sigma },
  { label: "Keep tool active", shortcut: "Q", Icon: Lock },
];

/** What it does, then the keys. Words in lower case are mouse actions. */
type Row = [label: string, ...keys: string[]];

const TABS = {
  Editing: [
    ["Undo", "⌘", "Z"],
    ["Redo", "⇧", "⌘", "Z"],
    ["Cut", "⌘", "X"],
    ["Copy", "⌘", "C"],
    ["Paste", "⌘", "V"],
    ["Duplicate", "⌘", "D"],
    ["Drag a copy", "Alt", "drag"],
    ["Delete", "⌫"],
    ["Select all", "⌘", "A"],
    ["Group", "⌘", "G"],
    ["Ungroup", "⇧", "⌘", "G"],
    ["Bring forward", "⌘", "]"],
    ["Send backward", "⌘", "["],
    ["Bring to front", "⇧", "⌘", "]"],
    ["Send to back", "⇧", "⌘", "["],
    ["Nudge", "↑", "↓", "←", "→"],
  ],
  Drawing: [
    ["Square, circle or straight angle", "hold", "⇧"],
    ["Draw from the center", "hold", "Alt"],
    ["Arrow without attaching", "hold", "⌘"],
    ["Bend a line or arrow", "drag its middle"],
    ["Make it straight again", "double-click its middle"],
    ["Edit text", "double-click"],
    ["Cancel", "Esc"],
  ],
  View: [
    ["Move around", "Space", "drag"],
    ["Zoom", "⌘", "scroll"],
    ["Zoom to 100%", "⌘", "0"],
    ["Fit drawing", "⇧", "1"],
    ["Fit selection", "⇧", "2"],
    ["AI commands", "/"],
    ["Quick message at the cursor", "C"],
    ["Show these shortcuts", "?"],
  ],
} satisfies Record<string, Row[]>;

type Tab = "Tools" | keyof typeof TABS;

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Tab>("Tools");
  useEffect(() => {
    const node = dialog.current!;
    if (!node.open) node.showModal();
  }, []);
  const rows: Row[] = tab === "Tools" ? [] : TABS[tab];
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: only the backdrop is clicked. Escape does the same.
    <dialog
      ref={dialog}
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="canvas-panel canvas-pop m-auto max-h-[85dvh] w-[min(600px,calc(100vw-2rem))] overflow-y-auto  p-0 text-(--ink) backdrop:bg-black/50"
    >
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">Keyboard shortcuts</h2>
          {/* A tooltip here would take the first Escape. */}
          <button
            type="button"
            aria-label="Close"
            className="canvas-press -mr-1.5  p-1.5 text-(--hint) hover:bg-(--ink)/10 hover:text-(--ink)"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <Choices
          value={tab}
          onChange={setTab}
          options={(["Tools", "Editing", "Drawing", "View"] as const).map(
            (name) => ({ value: name, label: name, content: name }),
          )}
        />
        {/* As tall as the longest tab, so that switching does not move it. */}
        <div className="mt-4 sm:min-h-[296px]">
          {tab === "Tools" ? (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {TOOLS.map(({ label, shortcut, Icon }) => (
                <li
                  key={label}
                  className="flex h-[52px] items-center gap-2.5  bg-(--ink)/6 px-3 text-[13px] leading-tight text-(--ink)"
                >
                  <Icon size={16} className="shrink-0 text-(--hint)" />
                  <span className="flex-1">{label}</span>
                  <Key>{shortcut}</Key>
                </li>
              ))}
            </ul>
          ) : (
            <dl className={rows.length > 8 ? "gap-8 sm:columns-2" : undefined}>
              {rows.map(([label, ...keys]) => (
                <div
                  key={label}
                  className="flex h-[37px] break-inside-avoid items-center justify-between gap-4 border-b border-(--soft) text-[13px]"
                >
                  <dt className="text-(--ink)">{label}</dt>
                  <dd className="flex shrink-0 items-center gap-1">
                    {keys.map((key) =>
                      /^[a-z]/.test(key) ? (
                        <span key={key} className="text-xs text-(--hint)">
                          {key}
                        </span>
                      ) : (
                        <Key key={key}>{key}</Key>
                      ),
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </dialog>
  );
}
