"use client";

import { useEffect, useRef } from "react";
import type { Bounds } from "@repo/canvas-engine";
import { onCanvasEvent, type CanvasViewport } from "../canvas Logic/events";

const button =
  "canvas-press flex h-[37px] items-center px-3.5 text-sm font-bold max-md:h-11";

/** Keep or Remove, right under a preview that is on the canvas. */
export function ResultBar({
  bounds,
  viewport,
  inset,
  keepLabel,
  onKeep,
  onRemove,
}: {
  bounds: Bounds;
  viewport: CanvasViewport;
  /** How much of the left side a panel covers. */
  inset: number;
  keepLabel: string;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const first = useRef(viewport);
  useEffect(() => {
    const place = (view: CanvasViewport) => {
      const bar = node.current;
      if (!bar) return;
      const between = (low: number, value: number, high: number) =>
        Math.max(low, Math.min(value, Math.max(low, high)));
      const middle =
        view.offsetX + ((bounds.minX + bounds.maxX) / 2) * view.zoom;
      const x = between(
        inset + 12,
        middle - bar.offsetWidth / 2,
        view.width - bar.offsetWidth - 12,
      );
      // Stays above the tools when the drawing reaches further down.
      const y = between(
        76,
        view.offsetY + bounds.maxY * view.zoom + 9,
        view.height - bar.offsetHeight - 160,
      );
      bar.style.transform = `translate(${x}px, ${y}px)`;
    };
    place(first.current);
    return onCanvasEvent("viewport", (view) => {
      first.current = view;
      place(view);
    });
  }, [bounds.minX, bounds.maxX, bounds.maxY, inset]);
  return (
    <div
      ref={node}
      role="group"
      aria-label="AI result"
      className="fixed top-0 left-0 z-20"
    >
      <div className="canvas-rise flex gap-[7px]">
        <button
          type="button"
          className={`${button} bg-(--mark) text-(--on-mark)`}
          onClick={onKeep}
        >
          {keepLabel}
        </button>
        <button
          type="button"
          className={`${button} border border-(--line) bg-(--panel) text-(--ink)`}
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
    </div>
  );
}
