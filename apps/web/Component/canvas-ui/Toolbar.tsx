"use client";

import { Fragment, useRef } from "react";
import {
  Circle,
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
  Sigma,
  Square,
  Triangle,
  Type,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { DrawingMode } from "../canvas Logic/types";
import { IconButton } from "./controls";

export const TOOL_GROUPS: Array<
  Array<{
    mode: DrawingMode;
    label: string;
    shortcut: string;
    Icon: typeof Hand;
  }>
> = [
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

/** The shortcut in the corner of a tool. Touch screens have no use for it. */
const Shortcut = ({ children }: { children: string }) => (
  <span
    aria-hidden
    className="absolute bottom-0.5 right-1 text-[10px] font-medium leading-none opacity-60 [@media(pointer:coarse)]:hidden"
  >
    {children}
  </span>
);

const Divider = () => (
  <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-white/10" />
);

export function Toolbar({
  mode,
  readOnly,
  disabled,
  keepTool,
  mathOpen,
  onMode,
  onKeepTool,
  onMath,
  onFiles,
}: {
  mode: DrawingMode;
  readOnly: boolean;
  disabled: boolean;
  keepTool: boolean;
  mathOpen: boolean;
  onMode: (mode: DrawingMode) => void;
  onKeepTool: (keep: boolean) => void;
  onMath: () => void;
  onFiles: (files: File[]) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const groups = readOnly ? TOOL_GROUPS.slice(0, 1) : TOOL_GROUPS;
  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      className="canvas-panel fixed bottom-4 left-1/2 z-30 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-2xl p-1.5 [scrollbar-width:none]"
    >
      {groups.map((group, index) => (
        <Fragment key={index}>
          {index > 0 && <Divider />}
          {group.map(({ mode: tool, label, shortcut, Icon }) => (
            <IconButton
              key={tool}
              label={label}
              shortcut={shortcut}
              active={mode === tool}
              className="relative"
              aria-pressed={mode === tool}
              disabled={disabled}
              onClick={() => onMode(tool)}
            >
              <Icon size={18} />
              <Shortcut>{shortcut}</Shortcut>
            </IconButton>
          ))}
        </Fragment>
      ))}
      {!readOnly && (
        <>
          <Divider />
          <IconButton
            label="Add image"
            disabled={disabled}
            onClick={() => fileInput.current?.click()}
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
            onClick={onMath}
          >
            <Sigma size={18} />
            <Shortcut>M</Shortcut>
          </IconButton>
          <Divider />
          <IconButton
            label={
              keepTool ? "Tool stays active after drawing" : "Keep tool active"
            }
            shortcut="Q"
            aria-pressed={keepTool}
            className={cn(
              "relative",
              keepTool ? "text-indigo-300" : "text-zinc-500",
            )}
            onClick={() => onKeepTool(!keepTool)}
          >
            {keepTool ? <Lock size={16} /> : <LockOpen size={16} />}
            <Shortcut>Q</Shortcut>
          </IconButton>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => {
              onFiles([...(event.currentTarget.files ?? [])]);
              event.currentTarget.value = "";
            }}
          />
        </>
      )}
    </div>
  );
}
