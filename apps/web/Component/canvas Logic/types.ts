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

export type ToolSettings = {
  /** Eraser diameter in screen pixels. */
  eraserSize: number;
  /** Stay on a drawing tool after using it instead of returning to select. */
  keepTool: boolean;
  /** How fast plots draw themselves, where 1 takes about four seconds. */
  drawSpeed: number;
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
