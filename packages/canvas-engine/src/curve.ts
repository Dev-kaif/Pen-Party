import type { CanvasElement, Point } from "./elements.js";

export type Line = Extract<CanvasElement, { type: "line" | "arrow" }>;

const CURVE_STEPS = 32;

/** The bend that takes a line from a to b through a point halfway. */
export function bendThrough(a: Point, b: Point, point: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  if (length < 1e-6) return undefined;
  const x = point.x - (a.x + b.x) / 2,
    y = point.y - (a.y + b.y) / 2;
  return { x: (x * dx + y * dy) / length, y: (y * dx - x * dy) / length };
}

/** The point a line passes halfway, before its rotation. */
export function middleOf(line: Line): Point {
  const { x1, y1, x2, y2, bend } = line;
  const middle = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  // Drawings can come from the clipboard or other clients.
  if (!Number.isFinite(bend?.x) || !Number.isFinite(bend?.y)) return middle;
  const dx = x2 - x1,
    dy = y2 - y1;
  return {
    x: middle.x + bend!.x * dx - bend!.y * dy,
    y: middle.y + bend!.x * dy + bend!.y * dx,
  };
}

/** The control point of a bent line, or null when it is straight. */
export function controlOf(line: Line): Point | null {
  if (!line.bend) return null;
  const middle = middleOf(line);
  const x = 2 * middle.x - (line.x1 + line.x2) / 2;
  const y = 2 * middle.y - (line.y1 + line.y2) / 2;
  return { x, y };
}

export function curveAt(a: Point, control: Point, b: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * control.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * control.y + t * t * b.y,
  };
}

/** A line as a polyline, before its rotation. */
export function linePoints(line: Line): Point[] {
  const a = { x: line.x1, y: line.y1 };
  const b = { x: line.x2, y: line.y2 };
  const control = controlOf(line);
  if (!control) return [a, b];
  return Array.from({ length: CURVE_STEPS + 1 }, (_, i) =>
    curveAt(a, control, b, i / CURVE_STEPS),
  );
}

export function withBend<T extends Line>(line: T, bend: Point | undefined): T {
  const copy = { ...line };
  if (bend) copy.bend = bend;
  else delete copy.bend;
  return copy;
}
