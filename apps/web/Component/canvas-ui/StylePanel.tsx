"use client";

import { useCallback, type CSSProperties, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  BringToFront,
  Copy,
  Group,
  Pipette,
  SendToBack,
  Trash2,
  Ungroup,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SelectionInfo } from "../canvas Logic/events";
import type {
  CanvasCommand,
  CanvasStyle,
  DrawingMode,
} from "../canvas Logic/types";
import { isLight } from "@repo/canvas-engine";
import { Button, Choices, IconButton } from "./controls";

/** Color, name, and how it looks when that differs. */
type Swatch = [color: string, name: string, look?: string];

const COLORS: Swatch[] = [
  ["#ffffff", "White"],
  ["#9ca3af", "Gray"],
  ["#ff6b6b", "Red"],
  ["#ffa94d", "Orange"],
  ["#ffe066", "Yellow"],
  ["#69db7c", "Green"],
  ["#4dabf7", "Blue"],
  ["#b197fc", "Purple"],
];
const COLORS_ON_LIGHT: Swatch[] = [
  ["#ffffff", "Black", "#1e1e24"],
  ...COLORS.slice(1),
];
const LAYERS = [
  ["back", "Send behind everything", "To back", "⇧⌘[", SendToBack],
  ["backward", "Move one layer down", "Down", "⌘[", ArrowDown],
  ["forward", "Move one layer up", "Up", "⌘]", ArrowUp],
  ["front", "Bring in front of everything", "To front", "⇧⌘]", BringToFront],
] as const;
const WIDTHS: Array<[number, string]> = [
  [2, "Thin"],
  [4, "Medium"],
  [8, "Thick"],
  [14, "Extra thick"],
];
const FONT_SIZES: Array<[number, string]> = [
  [18, "S"],
  [28, "M"],
  [44, "L"],
  [72, "XL"],
];
const FILLABLE = [
  "rectangle",
  "circle",
  "triangle",
  "polygon",
  "vectorPath",
  "rect",
];
const DASHABLE = [...FILLABLE, "line", "arrow", "polyline", "mathematical"];

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={title}>
      <p className="mb-1.5 text-xs font-medium text-zinc-400">{title}</p>
      {children}
    </div>
  );
}

export function ColorRow({
  value,
  onChange,
  allowNone = false,
  colors = COLORS,
  picker = true,
}: {
  value: string | null | undefined;
  onChange: (color: string | null) => void;
  allowNone?: boolean;
  colors?: Swatch[];
  /** Offers any color besides the listed ones. */
  picker?: boolean;
}) {
  const known =
    value === null || colors.some(([color]) => color === value?.toLowerCase());
  const ring = "ring-2 ring-indigo-400 ring-offset-2 ring-offset-[#17171f]";
  return (
    <div className="grid grid-cols-5 gap-2">
      {allowNone && (
        <button
          type="button"
          aria-label="No fill"
          title="No fill"
          aria-pressed={value === null}
          onClick={() => onChange(null)}
          className={cn(
            "canvas-press size-7 rounded-lg border border-white/20 bg-[linear-gradient(to_top_right,transparent_47%,#f87171_47%,#f87171_53%,transparent_53%)]",
            value === null && ring,
          )}
        />
      )}
      {colors.map(([color, name, look = color]) => (
        <button
          key={color}
          type="button"
          aria-label={name}
          title={name}
          aria-pressed={value?.toLowerCase() === color}
          onClick={() => onChange(color)}
          style={{ backgroundColor: look }}
          className={cn(
            "canvas-press size-7 rounded-lg",
            // Dark swatches need an edge to stand out from the panel.
            isLight(look) || "border border-white/20",
            value?.toLowerCase() === color && ring,
          )}
        />
      ))}
      {picker && (
        <label
          title="Custom color"
          style={!known && value ? { backgroundColor: value } : undefined}
          className={cn(
            "canvas-press relative flex size-7 cursor-pointer items-center justify-center rounded-lg border border-white/20 text-zinc-300",
            !known && value && ring,
          )}
        >
          {(known || !value) && <Pipette size={13} />}
          <input
            type="color"
            aria-label="Custom color"
            value={/^#[\da-f]{6}$/i.test(value ?? "") ? value! : "#ffffff"}
            onChange={(event) => onChange(event.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      )}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex justify-between text-xs font-medium text-zinc-400">
        {label}
        <span className="tabular-nums text-zinc-300">
          {Math.round(value)}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        className="canvas-range mt-1"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

export function StylePanel({
  mode,
  style,
  selection,
  eraserSize,
  className,
  onStyle,
  onEraserSize,
  onCommand,
  light,
  onHeight,
}: {
  mode: DrawingMode;
  style: CanvasStyle;
  selection: SelectionInfo | null;
  eraserSize: number;
  /** Whether the background is light, which turns the default color dark. */
  light: boolean;
  className?: string;
  onStyle: (style: Partial<CanvasStyle>) => void;
  onEraserSize: (size: number) => void;
  onCommand: (command: CanvasCommand) => void;
  /** Its height on screen, 0 while hidden. Must stay the same function. */
  onHeight: (height: number) => void;
}) {
  const measure = useCallback(
    (panel: HTMLElement | null) => {
      if (!panel) return;
      const observer = new ResizeObserver(() => onHeight(panel.offsetHeight));
      observer.observe(panel);
      return () => {
        observer.disconnect();
        onHeight(0);
      };
    },
    [onHeight],
  );
  const erasing = mode === "eraser" || mode === "precision-eraser";
  const selected = !!selection?.count;
  if (!selected && (mode === "select" || mode === "hand")) return null;
  // Shows the selection's own values; mixed values show nothing as chosen.
  const shown: Partial<CanvasStyle> = selected ? selection!.style : style;
  const kinds: string[] = selected ? selection!.types : [mode];
  const only = (names: string[]) => kinds.every((kind) => names.includes(kind));
  const some = (names: string[]) => kinds.some((kind) => names.includes(kind));

  return (
    <aside
      ref={measure}
      aria-label="Style"
      style={{ "--from": "top right" } as CSSProperties}
      className={cn(
        "canvas-panel canvas-pop fixed right-4 top-[68px] z-30 flex max-h-[calc(100dvh-220px)] lg:max-h-[calc(100dvh-140px)] w-[212px] flex-col gap-3 overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl p-3 text-zinc-100",
        className,
      )}
    >
      {erasing ? (
        <Slider
          label="Eraser size"
          value={eraserSize}
          min={8}
          max={100}
          suffix="px"
          onChange={onEraserSize}
        />
      ) : (
        <>
          {!only(["image"]) && (
            <Section title={only(["text"]) ? "Color" : "Stroke"}>
              <ColorRow
                colors={light ? COLORS_ON_LIGHT : COLORS}
                value={shown.strokeColor}
                onChange={(color) => onStyle({ strokeColor: color! })}
              />
            </Section>
          )}
          {some(FILLABLE) && (
            <Section title="Fill">
              <ColorRow
                allowNone
                value={shown.fillColor}
                onChange={(fillColor) => onStyle({ fillColor })}
              />
            </Section>
          )}
          {!only(["image", "text"]) && (
            <Section title="Width">
              <Choices
                value={shown.strokeWidth}
                onChange={(strokeWidth) => onStyle({ strokeWidth })}
                options={WIDTHS.map(([value, label]) => ({
                  value,
                  label,
                  content: (
                    <span
                      className="w-5 rounded-full bg-current"
                      style={{ height: Math.max(1.5, value * 0.7) }}
                    />
                  ),
                }))}
              />
            </Section>
          )}
          {some(DASHABLE) && (
            <Section title="Line">
              <Choices
                value={shown.strokeStyle}
                onChange={(strokeStyle) => onStyle({ strokeStyle })}
                options={(["solid", "dashed", "dotted"] as const).map(
                  (value) => ({
                    value,
                    label: value[0]!.toUpperCase() + value.slice(1),
                    content: (
                      <span
                        className="w-6 border-t-2 border-current"
                        style={{ borderTopStyle: value }}
                      />
                    ),
                  }),
                )}
              />
            </Section>
          )}
          {some(["text"]) && (
            <Section title="Text size">
              <Choices
                value={shown.fontSize}
                onChange={(fontSize) => onStyle({ fontSize })}
                options={FONT_SIZES.map(([value, label]) => ({
                  value,
                  label: `${label}, ${value}px`,
                  content: label,
                }))}
              />
            </Section>
          )}
          <Slider
            label="Opacity"
            value={(shown.opacity ?? 1) * 100}
            min={10}
            max={100}
            step={5}
            suffix="%"
            onChange={(value) => onStyle({ opacity: value / 100 })}
          />
        </>
      )}
      {selected && (
        <>
          <Section title="Layer">
            <div className="grid grid-cols-4 gap-0.5 rounded-lg bg-black/30 p-0.5">
              {LAYERS.map(([command, label, short, shortcut, Icon]) => (
                <IconButton
                  key={command}
                  label={label}
                  shortcut={shortcut}
                  side="bottom"
                  className="h-11 w-auto flex-col gap-1 rounded-md"
                  onClick={() => onCommand(command)}
                >
                  <Icon size={16} />
                  <span className="text-[10px] font-medium leading-none">
                    {short}
                  </span>
                </IconButton>
              ))}
            </div>
          </Section>
          <div className="grid grid-cols-2 gap-1.5">
            {selection!.count > 1 && (
              <Button
                title="Group (⌘G)"
                className={cn("px-2", !selection!.grouped && "col-span-2")}
                onClick={() => onCommand("group")}
              >
                <Group size={14} />
                Group
              </Button>
            )}
            {selection!.grouped && (
              <Button
                title="Ungroup (⇧⌘G)"
                className={cn("px-2", selection!.count < 2 && "col-span-2")}
                onClick={() => onCommand("ungroup")}
              >
                <Ungroup size={14} />
                Ungroup
              </Button>
            )}
            <Button
              title="Duplicate (⌘D)"
              className="px-1"
              onClick={() => onCommand("duplicate")}
            >
              <Copy size={14} className="shrink-0" />
              Duplicate
            </Button>
            <Button
              title="Delete (⌫)"
              tone="danger"
              className="px-2"
              onClick={() => onCommand("delete")}
            >
              <Trash2 size={14} />
              Delete
            </Button>
          </div>
        </>
      )}
    </aside>
  );
}
