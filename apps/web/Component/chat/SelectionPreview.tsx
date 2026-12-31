"use client";

import { useEffect, useState } from "react";
import { MousePointer2 } from "lucide-react";
import type { ChatCommand } from "@repo/common/chat";
import { cn } from "@/lib/utils";
import type { SelectionInfo } from "../canvas Logic/events";
import { link } from "./styles";

export type SelectionProps = {
  selection: SelectionInfo | null;
  /** A small picture of what is selected. */
  onCapture: () => Promise<Blob | null>;
  onShowSelection: () => void;
  /** Makes room to select something, where the chat covers the canvas. */
  onSelect?: () => void;
};

/** Follows the selection, also while it is being changed. */
function usePicture({
  selection,
  onCapture,
}: Pick<SelectionProps, "selection" | "onCapture">) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!selection?.count) return;
    let current = true;
    const timer = setTimeout(async () => {
      const picture = await onCapture();
      if (current) setSrc(picture ? URL.createObjectURL(picture) : "");
    }, 80);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // The way to capture it is made again on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);
  useEffect(() => () => URL.revokeObjectURL(src), [src]);
  return selection?.count ? src : "";
}

/** Exactly what the AI is going to look at, or how to choose it. */
export function SelectionPreview({
  command,
  onCommand,
  ...props
}: SelectionProps & {
  command: ChatCommand;
  /** For switching to the other command, when this one is only a guess. */
  onCommand?: (command: ChatCommand) => void;
}) {
  const { selection, onShowSelection, onSelect } = props;
  const src = usePicture(props);
  const count = selection?.count ?? 0;
  const frame = "flex h-12 w-16 shrink-0 items-center justify-center border-2";
  return (
    <div className="flex items-center gap-2.5 border-b border-(--soft) p-1.5 text-sm leading-tight">
      {count ? (
        <>
          <button
            type="button"
            onClick={onShowSelection}
            aria-label="Show the selection on the canvas"
            title="Show on canvas"
            className={`canvas-press ${frame} overflow-hidden border-(--mark)`}
          >
            {src && (
              // Made here from the canvas. There is nothing to optimize.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={src}
                alt="What is selected"
                className="h-full w-full object-contain"
              />
            )}
          </button>
          <span className="min-w-0 flex-1 text-(--hint)" aria-live="polite">
            {count === 1 ? "1 item" : `${count} items`} selected
          </span>
          {onCommand && (
            <div
              role="group"
              aria-label="What to do with it"
              className="mr-1 flex shrink-0 border-2 border-(--line)"
            >
              {(["improve", "solve"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === command}
                  title={
                    option === "improve"
                      ? "Change or tidy the drawing"
                      : "Work out the answer"
                  }
                  // Keeps the focus, and the keyboard of phones, in the message.
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => onCommand(option)}
                  className={cn(
                    "canvas-press h-8 px-2.5 font-bold max-md:h-11",
                    option === command
                      ? "bg-(--mark) text-(--on-mark)"
                      : "hover:bg-(--ink)/8",
                  )}
                >
                  {option === "improve" ? "Improve" : "Solve"}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <span className={`${frame} border-dashed border-(--line)`}>
            <MousePointer2 size={18} aria-hidden />
          </span>
          <span className="min-w-0 flex-1" aria-live="polite">
            <b className="block">Nothing selected</b>
            <span className="text-(--hint)">
              {onSelect
                ? `Select what to ${command}`
                : `Click or drag around what to ${command}`}
            </span>
          </span>
          {onSelect && (
            <button type="button" className={`${link} mr-2`} onClick={onSelect}>
              Select
            </button>
          )}
        </>
      )}
    </div>
  );
}
