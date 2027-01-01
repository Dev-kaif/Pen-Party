"use client";

import { ArrowLeft, Shuffle } from "lucide-react";
import { PRESETS, sampleMath, type Preset } from "@repo/math-engine";
import { cn } from "@/lib/utils";
import { Button } from "./controls";

const ALL = PRESETS.flatMap(({ presets }) => presets);
const SIZE = 100;
const MARGIN = 7;
const pictures = new Map<string, string>();

/** The curve as a path that fits a square, worked out once. */
function pictureOf({ name, definition }: Preset) {
  const known = pictures.get(name);
  if (known !== undefined) return known;
  const curves = sampleMath(definition);
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { x, y } of curves.flat()) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, -y);
    bottom = Math.max(bottom, -y);
  }
  const scale = (SIZE - 2 * MARGIN) / Math.max(right - left, bottom - top);
  const place = (value: number, from: number, to: number) =>
    (SIZE / 2 + (value - (from + to) / 2) * scale).toFixed(1);
  const path = curves
    .map(
      (points) =>
        `M${points.map(({ x, y }) => `${place(x, left, right)} ${place(-y, top, bottom)}`).join("L")}`,
    )
    .join("");
  pictures.set(name, path);
  return path;
}

export function MathPicture({
  preset,
  className,
}: {
  preset: Preset;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className={cn("math-picture", className)}
    >
      <path d={pictureOf(preset)} />
    </svg>
  );
}

/** Every curve to start from, as a picture of what it gives. */
export function MathGallery({
  onPick,
  onBack,
}: {
  onPick: (preset: Preset) => void;
  onBack: () => void;
}) {
  return (
    <div className="canvas-rise flex flex-col gap-4">
      <div className="flex gap-2">
        <Button onClick={onBack} className="flex-1 px-2">
          <ArrowLeft size={15} />
          Back
        </Button>
        <Button
          onClick={() => onPick(ALL[Math.floor(Math.random() * ALL.length)]!)}
          className="flex-[1.5] px-2"
        >
          <Shuffle size={14} />
          Surprise me
        </Button>
      </div>
      {PRESETS.map(({ title, presets }) => (
        <section key={title} aria-label={title}>
          <h3 className="mb-2 font-bold">{title}</h3>
          <ul className="grid grid-cols-3 gap-1.5">
            {presets.map((preset) => (
              <li key={preset.name}>
                <button
                  type="button"
                  onClick={() => onPick(preset)}
                  className="canvas-press flex h-full w-full flex-col border-2 border-(--soft) hover:border-(--line) hover:bg-(--mark) hover:text-(--on-mark)"
                >
                  <MathPicture preset={preset} className="aspect-square" />
                  <span className="flex flex-1 items-center justify-center px-1 pb-1.5 text-center text-[11px] leading-tight">
                    {preset.name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
