import type { CanvasElement } from "@repo/canvas-engine";

export type DrawingMode =
  | "select"
  | "hand"
  | "rect"
  | "circle"
  | "triangle"
  | "line"
  | "arrow"
  | "freehand"
  | "text"
  | "eraser"
  | "precision-eraser";

export type CanvasStyle = {
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: "solid" | "dashed" | "dotted";
  /** null means no fill. */
  fillColor: string | null;
  opacity: number;
  fontSize: number;
};

export type CanvasBackground = {
  color: string;
  pattern: "dots" | "grid" | "plain";
};

export const DEFAULT_BACKGROUND: CanvasBackground = {
  color: "#111110",
  pattern: "grid",
};
export const LIGHT_BACKGROUND: CanvasBackground = {
  color: "#ffffff",
  pattern: "grid",
};

/** What the canvas looks like until someone picks a background. */
export const themeBackground = (dark: boolean) =>
  dark ? DEFAULT_BACKGROUND : LIGHT_BACKGROUND;

/** A saved choice. The default of earlier versions was never a choice. */
export function chosenBackground(value: unknown): CanvasBackground | null {
  if (!value) return null;
  const background = readBackground(value);
  return background.color === "#0d0d12" && background.pattern === "dots"
    ? null
    : background;
}

/** A saved background, or the default for anything that is not one. */
function readBackground(value: unknown): CanvasBackground {
  const { color, pattern } = (value ?? {}) as Partial<CanvasBackground>;
  return {
    color:
      typeof color === "string" && /^#[\da-f]{6}$/i.test(color)
        ? color
        : DEFAULT_BACKGROUND.color,
    pattern:
      pattern === "grid" || pattern === "plain" || pattern === "dots"
        ? pattern
        : DEFAULT_BACKGROUND.pattern,
  };
}

export type ToolSettings = {
  /** Eraser diameter in screen pixels. */
  eraserSize: number;
  /** Stay on a drawing tool after using it instead of returning to select. */
  keepTool: boolean;
  /** How fast plots draw themselves, where 1 takes about four seconds. */
  drawSpeed: number;
  /** Personal: other people in the room keep their own. */
  background: CanvasBackground;
};

export const DEFAULT_STYLE: CanvasStyle = {
  strokeColor: "#ffffff",
  strokeWidth: 4,
  strokeStyle: "solid",
  fillColor: null,
  opacity: 1,
  fontSize: 28,
};

export type RoomRole = "OWNER" | "EDITOR" | "VIEWER";

export type CanvasCommand =
  | "undo"
  | "redo"
  | "group"
  | "ungroup"
  | "front"
  | "back"
  | "forward"
  | "backward"
  | "delete"
  | "duplicate"
  | "copy"
  | "cut"
  | "paste"
  | "select-all";

export type Shape = CanvasElement;

export const DRAW_SPEEDS = [0.25, 0.5, 1, 2, 4] as const;
