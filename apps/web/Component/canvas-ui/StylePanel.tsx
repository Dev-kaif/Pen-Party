"use client";

import type { CSSProperties, ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  BringToFront,
  Copy,
  Group,
  Layers,
  Pipette,
  SendToBack,
  Trash2,
  Type,
  Ungroup,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SelectionInfo } from "../canvas Logic/events";
import type {
  CanvasCommand,
  CanvasStyle,
  DrawingMode,
} from "../canvas Logic/types";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
      <p className="mb-1.5 text-xs font-bold text-(--hint)">{title}</p>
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
  const ring = "ring-2 ring-(--ink) ring-offset-2 ring-offset-(--panel)";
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
            "canvas-press size-7 rounded-lg border border-(--line) bg-[linear-gradient(to_top_right,transparent_47%,#f87171_47%,#f87171_53%,transparent_53%)]",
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
            "border border-(--line)",
            value?.toLowerCase() === color && ring,
          )}
        />
      ))}
      {picker && (
        <label
          title="Custom color"
          style={!known && value ? { backgroundColor: value } : undefined}
          className={cn(
            "canvas-press relative flex size-7 cursor-pointer items-center justify-center rounded-lg border border-(--line)",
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
      <span className="flex justify-between text-xs font-bold text-(--hint)">
        {label}
        <span className="tabular-nums">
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

/** A button on phones that opens some of the options. */
function Choice({
  label,
  icon,
  children,
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        title={label}
        className="canvas-press flex size-9 shrink-0 items-center justify-center hover:bg-(--ink)/10 data-[state=open]:bg-(--ink)/10"
      >
        {icon}
      </PopoverTrigger>
      <PopoverContent className="flex w-[204px] flex-col gap-3">
        {children}
      </PopoverContent>
    </Popover>
  );
}

/**
 * How things look. Wider screens show every option at once; phones keep them
 * behind a small bar, to leave the drawing in view.
 */
export function StylePanel({
  mode,
  style,
  selection,
  phone,
  eraserSize,
  onStyle,
  onEraserSize,
  onCommand,
  onAskAi,
  light,
}: {
  mode: DrawingMode;
  style: CanvasStyle;
  selection: SelectionInfo | null;
  phone: boolean;
  eraserSize: number;
  /** Whether the background is light, which turns the default color dark. */
  light: boolean;
  onStyle: (style: Partial<CanvasStyle>) => void;
  onEraserSize: (size: number) => void;
  onCommand: (command: CanvasCommand) => void;
  /** Opens the chat to do something with the selection. */
  onAskAi: () => void;
}) {
  const erasing = mode === "eraser" || mode === "precision-eraser";
  const selected = !!selection?.count;
  if (!selected && (mode === "select" || mode === "hand")) return null;
  // Shows the selection's own values; mixed values show nothing as chosen.
  const shown: Partial<CanvasStyle> = selected ? selection!.style : style;
  const kinds: string[] = selected ? selection!.types : [mode];
  const only = (names: string[]) => kinds.every((kind) => names.includes(kind));
  const some = (names: string[]) => kinds.some((kind) => names.includes(kind));
  const colors = light ? COLORS_ON_LIGHT : COLORS;

  const eraser = (
    <Slider
      label="Eraser size"
      value={eraserSize}
      min={8}
      max={100}
      suffix="px"
      onChange={onEraserSize}
    />
  );
  const stroke = !only(["image"]) && (
    <ColorRow
      colors={colors}
      value={shown.strokeColor}
      onChange={(color) => onStyle({ strokeColor: color! })}
    />
  );
  const fill = some(FILLABLE) && (
    <ColorRow
      allowNone
      value={shown.fillColor}
      onChange={(fillColor) => onStyle({ fillColor })}
    />
  );
  const line = !only(["image"]) && (
    <>
      {!only(["text"]) && (
        <Section title="Width">
          <Choices
            value={shown.strokeWidth}
            onChange={(strokeWidth) => onStyle({ strokeWidth })}
            options={WIDTHS.map(([value, label]) => ({
              value,
              label,
              content: (
                <span
                  className="w-5 bg-current"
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
            options={(["solid", "dashed", "dotted"] as const).map((value) => ({
              value,
              label: value[0]!.toUpperCase() + value.slice(1),
              content: (
                <span
                  className="w-6 border-t-2 border-current"
                  style={{ borderTopStyle: value }}
                />
              ),
            }))}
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
    </>
  );
  const opacity = (
    <Slider
      label="Opacity"
      value={(shown.opacity ?? 1) * 100}
      min={10}
      max={100}
      step={5}
      suffix="%"
      onChange={(value) => onStyle({ opacity: value / 100 })}
    />
  );
  const layers = selected && (
    <>
      <div className="grid grid-cols-4 gap-0.5">
        {LAYERS.map(([command, label, short, shortcut, Icon]) => (
          <IconButton
            key={command}
            label={label}
            shortcut={shortcut}
            side="bottom"
            className="h-11 w-auto flex-col gap-1"
            onClick={() => onCommand(command)}
          >
            <Icon size={16} />
            <span className="text-[10px] leading-none font-bold">{short}</span>
          </IconButton>
        ))}
      </div>
      {selection!.count > 1 && (
        <Button title="Group (⌘G)" onClick={() => onCommand("group")}>
          <Group size={14} />
          Group
        </Button>
      )}
      {selection!.grouped && (
        <Button title="Ungroup (⇧⌘G)" onClick={() => onCommand("ungroup")}>
          <Ungroup size={14} />
          Ungroup
        </Button>
      )}
    </>
  );

  if (!phone)
    return (
      <aside
        aria-label="Style"
        style={{ "--from": "top right" } as CSSProperties}
        className="canvas-panel canvas-pop fixed top-[66px] right-3.5 z-30 flex max-h-[calc(100dvh-200px)] w-[214px] flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-contain p-3 lg:max-h-[calc(100dvh-130px)] lg:[@media(min-height:861px)]:max-h-[calc(100dvh-250px)]"
      >
        {selected && (
          <Button
            tone="primary"
            title="Improve or solve the selection"
            onClick={onAskAi}
          >
            Ask AI
          </Button>
        )}
        {erasing && !selected ? (
          eraser
        ) : (
          <>
            {stroke && (
              <Section title={only(["text"]) ? "Color" : "Stroke"}>
                {stroke}
              </Section>
            )}
            {fill && <Section title="Fill">{fill}</Section>}
            {line}
            {opacity}
          </>
        )}
        {selected && (
          <>
            <Section title="Layer">
              <div className="flex flex-col gap-1.5">{layers}</div>
            </Section>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                title="Duplicate (⌘D)"
                className="gap-1 px-1 text-xs"
                onClick={() => onCommand("duplicate")}
              >
                <Copy size={14} className="shrink-0" />
                Duplicate
              </Button>
              <Button
                title="Delete (⌫)"
                tone="danger"
                className="gap-1 px-1 text-xs"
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

  const look = colors.find(
    ([color]) => color === shown.strokeColor?.toLowerCase(),
  );
  return (
    <aside
      aria-label="Style"
      className="canvas-panel fixed top-[70px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 p-[3px]"
    >
      {selected && (
        <button
          type="button"
          aria-label="Ask AI"
          title="Ask AI"
          onClick={onAskAi}
          className="canvas-press flex size-9 shrink-0 items-center justify-center bg-(--mark) text-sm font-bold text-(--on-mark)"
        >
          AI
        </button>
      )}
      {erasing && !selected ? (
        <div className="w-52 px-2 py-1">{eraser}</div>
      ) : (
        <>
          {stroke && (
            <Choice
              label={only(["text"]) ? "Color" : "Stroke"}
              icon={
                <span
                  className="size-[18px] rounded-full border-[5px]"
                  style={{
                    borderColor:
                      look?.[2] ?? shown.strokeColor ?? "var(--hint)",
                  }}
                />
              }
            >
              {stroke}
              {opacity}
            </Choice>
          )}
          {fill && (
            <Choice
              label="Fill"
              icon={
                <span
                  className={cn(
                    "size-[18px] rounded-[4px] border-2 border-(--ink)",
                    !shown.fillColor &&
                      "bg-[linear-gradient(to_top_right,transparent_45%,currentColor_45%,currentColor_55%,transparent_55%)]",
                  )}
                  style={{ backgroundColor: shown.fillColor ?? undefined }}
                />
              }
            >
              {fill}
            </Choice>
          )}
          {line && (
            <Choice
              label={only(["text"]) ? "Text size" : "Line style"}
              icon={
                only(["text"]) ? (
                  <Type size={18} />
                ) : (
                  <span className="flex w-[18px] flex-col gap-[3px]">
                    <span className="h-px bg-current" />
                    <span className="h-[3px] bg-current" />
                    <span className="h-1 bg-current" />
                  </span>
                )
              }
            >
              {line}
            </Choice>
          )}
        </>
      )}
      {selected && (
        <>
          <Choice label="Layers" icon={<Layers size={18} />}>
            {layers}
            {only(["image"]) && opacity}
          </Choice>
          <span aria-hidden className="mx-1 h-5 w-px bg-(--soft)" />
          <IconButton label="Duplicate" onClick={() => onCommand("duplicate")}>
            <Copy size={18} />
          </IconButton>
          <IconButton label="Delete" onClick={() => onCommand("delete")}>
            <Trash2 size={18} />
          </IconButton>
        </>
      )}
    </aside>
  );
}
