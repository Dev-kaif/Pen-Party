"use client";

import { Fragment, useRef, useState } from "react";
import {
  Circle,
  Ellipsis,
  Eraser,
  Hand,
  ImagePlus,
  Lock,
  LockOpen,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Scissors,
  Shapes,
  Sigma,
  Square,
  Triangle,
  Type,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { DrawingMode } from "../canvas Logic/types";
import { AiMenu, AiSheet, type AiActions } from "./AiMenu";
import { useSvgPicker, type MenuActions } from "./CanvasMenu";
import { IconButton } from "./controls";

type Tool = {
  mode: DrawingMode;
  label: string;
  shortcut: string;
  Icon: typeof Hand;
};

export const TOOL_GROUPS: Tool[][] = [
  [
    { mode: "select", label: "Select", shortcut: "V", Icon: MousePointer2 },
    { mode: "hand", label: "Move around", shortcut: "H", Icon: Hand },
  ],
  [
    { mode: "freehand", label: "Pen", shortcut: "P", Icon: Pencil },
    { mode: "rect", label: "Rectangle", shortcut: "R", Icon: Square },
    { mode: "circle", label: "Ellipse", shortcut: "O", Icon: Circle },
    { mode: "triangle", label: "Triangle", shortcut: "Y", Icon: Triangle },
    { mode: "line", label: "Line", shortcut: "L", Icon: Minus },
    { mode: "arrow", label: "Arrow", shortcut: "A", Icon: MoveUpRight },
    { mode: "text", label: "Text", shortcut: "T", Icon: Type },
  ],
  [
    { mode: "eraser", label: "Eraser", shortcut: "E", Icon: Eraser },
    {
      mode: "precision-eraser",
      label: "Cut parts of strokes",
      shortcut: "X",
      Icon: Scissors,
    },
  ],
];
const TOOLS = TOOL_GROUPS.flat();
const tool = (mode: DrawingMode) => TOOLS.find((item) => item.mode === mode)!;

type ToolbarProps = {
  mode: DrawingMode;
  readOnly: boolean;
  disabled: boolean;
  keepTool: boolean;
  mathOpen: boolean;
  onMode: (mode: DrawingMode) => void;
  onKeepTool: (keep: boolean) => void;
  onMath: () => void;
  onFiles: (files: File[]) => void;
  ai: AiActions;
};

function useImagePicker(onFiles: (files: File[]) => void) {
  const ref = useRef<HTMLInputElement>(null);
  return {
    open: () => ref.current?.click(),
    input: (
      <input
        ref={ref}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          onFiles([...(event.currentTarget.files ?? [])]);
          event.currentTarget.value = "";
        }}
      />
    ),
  };
}

/** The shortcut in the corner of a tool. Touch screens have no use for it. */
const Shortcut = ({ children }: { children: string }) => (
  <span
    aria-hidden
    className="absolute right-0.5 bottom-0.5 text-[9px] leading-none font-bold opacity-50 [@media(pointer:coarse)]:hidden"
  >
    {children}
  </span>
);

export function Toolbar(props: ToolbarProps) {
  const { mode, readOnly, disabled, keepTool, mathOpen } = props;
  const picker = useImagePicker(props.onFiles);
  const groups = readOnly ? TOOL_GROUPS.slice(0, 1) : TOOL_GROUPS;
  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      className="canvas-panel fixed bottom-[76px] left-1/2 z-30 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center overflow-x-auto p-[3px] [scrollbar-width:none] lg:bottom-3.5"
    >
      {groups.map((group, index) => (
        <Fragment key={index}>
          {index > 0 && <span aria-hidden className="w-3 shrink-0" />}
          {group.map(({ mode: id, label, shortcut, Icon }) => (
            <IconButton
              key={id}
              label={label}
              shortcut={shortcut}
              active={mode === id}
              className="relative"
              aria-pressed={mode === id}
              disabled={disabled}
              onClick={() => props.onMode(id)}
            >
              <Icon size={18} />
              <Shortcut>{shortcut}</Shortcut>
            </IconButton>
          ))}
        </Fragment>
      ))}
      {!readOnly && (
        <>
          <span aria-hidden className="w-3 shrink-0" />
          <IconButton
            label="Add image"
            disabled={disabled}
            onClick={picker.open}
          >
            <ImagePlus size={18} />
          </IconButton>
          <IconButton
            label="Math and simulations"
            shortcut="M"
            active={mathOpen}
            className="relative"
            aria-pressed={mathOpen}
            disabled={disabled}
            onClick={props.onMath}
          >
            <Sigma size={18} />
            <Shortcut>M</Shortcut>
          </IconButton>
          <span aria-hidden className="w-3 shrink-0" />
          <IconButton
            label={
              keepTool ? "Tool stays active after drawing" : "Keep tool active"
            }
            shortcut="Q"
            aria-pressed={keepTool}
            className={cn("relative", keepTool && "bg-(--mark)")}
            onClick={() => props.onKeepTool(!keepTool)}
          >
            {keepTool ? (
              <Lock size={17} className="text-(--on-mark)" />
            ) : (
              <LockOpen size={17} />
            )}
            <Shortcut>Q</Shortcut>
          </IconButton>
          {picker.input}
        </>
      )}
      <AiMenu {...props.ai} />
    </div>
  );
}

const PHONE_SHAPES: DrawingMode[] = [
  "rect",
  "circle",
  "triangle",
  "line",
  "arrow",
];

const cell =
  "canvas-press flex h-[56px] min-w-0 flex-1 items-center justify-center disabled:opacity-35";
const pressed = "bg-(--ink) text-(--panel)";

export function PhoneToolbar(props: ToolbarProps & { menu: MenuActions }) {
  const { mode, readOnly, disabled, menu } = props;
  const [shapesOpen, setShapesOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const picker = useImagePicker(props.onFiles);
  const svg = useSvgPicker(menu.onImport);
  const shape = PHONE_SHAPES.includes(mode) ? tool(mode) : null;
  const button = (id: DrawingMode) => {
    const { label, Icon } = tool(id);
    return (
      <button
        type="button"
        aria-label={label}
        aria-pressed={mode === id}
        disabled={disabled}
        onClick={() => props.onMode(id)}
        className={cn(cell, mode === id && pressed)}
      >
        <Icon size={22} />
      </button>
    );
  };
  const selection = menu.hasSelection ? "selection as " : "";
  const more: Array<[string, () => void, boolean?]> = [
    ["Move around", () => props.onMode("hand")],
    ...(readOnly
      ? []
      : ([
          ["Cut parts of strokes", () => props.onMode("precision-eraser")],
          ["Add image", picker.open],
          ["Math and simulations", props.onMath],
          [
            props.keepTool ? "Stop keeping the tool" : "Keep tool active",
            () => props.onKeepTool(!props.keepTool),
          ],
          ["Import SVG", svg.open],
        ] satisfies Array<[string, () => void]>)),
    [`Export ${selection}PNG`, () => menu.onExport("png")],
    [`Export ${selection}SVG`, () => menu.onExport("svg")],
    ["Fit drawing", menu.onFit],
    ["Background", menu.onBackground],
    ...(menu.isOwner
      ? ([["Clear canvas", menu.onClear, true]] satisfies Array<
          [string, () => void, boolean]
        >)
      : []),
  ];
  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      className="canvas-panel fixed inset-x-3 bottom-5 z-30 flex"
    >
      {button("select")}
      {readOnly ? (
        button("hand")
      ) : (
        <>
          {button("freehand")}
          <Popover open={shapesOpen} onOpenChange={setShapesOpen}>
            <PopoverTrigger
              aria-label="Shapes"
              disabled={disabled}
              className={cn(cell, shape && pressed)}
            >
              {shape ? <shape.Icon size={22} /> : <Shapes size={22} />}
            </PopoverTrigger>
            <PopoverContent side="top" className="flex gap-1 p-1">
              {PHONE_SHAPES.map((id) => {
                const { label, Icon } = tool(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={label}
                    aria-pressed={mode === id}
                    onClick={() => {
                      props.onMode(id);
                      setShapesOpen(false);
                    }}
                    className={cn(
                      "canvas-press flex size-12 items-center justify-center",
                      mode === id && pressed,
                    )}
                  >
                    <Icon size={22} />
                  </button>
                );
              })}
            </PopoverContent>
          </Popover>
          {button("text")}
          {button("eraser")}
        </>
      )}
      <button
        type="button"
        aria-label="More"
        onClick={() => setMoreOpen(true)}
        className={cell}
      >
        <Ellipsis size={22} />
      </button>
      <AiSheet {...props.ai} className="h-[56px] w-16 shrink-0" />
      {moreOpen && (
        <Dialog open onOpenChange={setMoreOpen}>
          <DialogContent>
            <DialogTitle>More</DialogTitle>
            <ul className="border-t-2 border-(--soft)">
              {more.map(([label, action, danger]) => (
                <li key={label} className="border-b-2 border-(--soft)">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      action();
                    }}
                    className={cn(
                      "w-full cursor-pointer py-3 text-left text-[17px] font-bold",
                      danger && "text-(--danger)",
                    )}
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </DialogContent>
        </Dialog>
      )}
      {picker.input}
      {svg.input}
    </div>
  );
}
