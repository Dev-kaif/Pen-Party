import type { CanvasElement, Point } from "./elements.js";
import {
  boundsOf,
  centerOf,
  distanceToSegment as pointSegment,
  geometryBoundsOf,
  isSolid,
  outlineContains,
  outlineOf,
  rotatePoint,
  type Bounds,
} from "./geometry.js";
import { simplify } from "./tools.js";
import { bendThrough, controlOf, curveAt, withBend } from "./curve.js";

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function segmentDistance(a: Point, b: Point, c: Point, d: Point) {
  if (segmentsCross(a, b, c, d)) return 0;
  return Math.min(
    pointSegment(a, c, d),
    pointSegment(b, c, d),
    pointSegment(c, a, b),
    pointSegment(d, a, b),
  );
}
function orient(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
  const ab1 = orient(a, b, c),
    ab2 = orient(a, b, d),
    cd1 = orient(c, d, a),
    cd2 = orient(c, d, b);
  return (
    ab1 * ab2 <= 0 &&
    cd1 * cd2 <= 0 &&
    Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <=
      Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) &&
    Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) <=
      Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y))
  );
}
function edges(points: Point[]) {
  return points.slice(1).map((p, i) => [points[i]!, p] as const);
}
export function sweptIntersects(
  element: CanvasElement,
  trajectory: Point[],
  radius: number,
): boolean {
  if (!trajectory.length) return false;
  if (!overlap(boundsOf(element), pathBounds(trajectory, radius))) return false;
  const local = toLocal(element, trajectory);
  const outline = outlineOf(element);
  // Only filled content is touched from the inside. Erasing within an empty
  // frame must not remove the frame.
  if (
    isSolid(element) &&
    local.some((point) => outlineContains(outline, point))
  )
    return true;
  const reach =
    radius +
    (element.strokeWidth ??
      ("size" in element ? element.size : undefined) ??
      0) /
      2;
  const sweeps =
    local.length === 1 ? [[local[0]!, local[0]!] as const] : edges(local);
  for (const path of outline) {
    const segments =
      path.length === 1 ? [[path[0]!, path[0]!] as const] : edges(path);
    for (const [a, z] of sweeps)
      for (const [c, d] of segments)
        if (segmentDistance(a, z, c, d) <= reach) return true;
  }
  return false;
}

function toLocal(element: CanvasElement, points: Point[]) {
  if (!element.rotation) return points;
  const center = centerOf(geometryBoundsOf(element));
  return points.map((point) => rotatePoint(point, center, -element.rotation!));
}

/**
 * Removes the part of an outline under the eraser and returns what remains.
 * Returns null for content that has no outline to cut (text, images, fills).
 * Pieces keep the source id; the caller assigns new ones.
 */
export function cutElement(
  element: CanvasElement,
  trajectory: Point[],
  radius: number,
): CanvasElement[] | null {
  if (
    isSolid(element) ||
    element.type === "mathematical" ||
    element.type === "eraser"
  )
    return null;
  const width = element.strokeWidth ?? 1;
  const center = centerOf(geometryBoundsOf(element));
  const angle = element.rotation ?? 0;
  const pieces = outlineOf(element).flatMap((path) =>
    splitFreehand(
      path.map((point) => rotatePoint(point, center, angle)),
      trajectory,
      radius,
      width,
    ),
  );
  const { id, opacity, strokeColor, strokeOpacity, strokeStyle, groupId } =
    element;
  const style = {
    id,
    strokeWidth: width,
    ...(opacity === undefined ? {} : { opacity }),
    ...(strokeColor === undefined ? {} : { strokeColor }),
    ...(strokeOpacity === undefined ? {} : { strokeOpacity }),
    ...(strokeStyle === undefined ? {} : { strokeStyle }),
    ...(groupId === undefined ? {} : { groupId }),
  };
  return pieces.map((points): CanvasElement => {
    if (element.type === "freehand")
      return { ...style, type: "freehand", points };
    const first = points[0]!,
      last = points.at(-1)!;
    if (element.type === "line" || element.type === "arrow") {
      const tip = rotatePoint({ x: element.x2, y: element.y2 }, center, angle);
      const piece: CanvasElement = {
        ...style,
        type:
          element.type === "arrow" && distance(last, tip) < 0.1
            ? "arrow"
            : "line",
        x1: first.x,
        y1: first.y,
        x2: last.x,
        y2: last.y,
      };
      const control = controlOf(element);
      if (!control) return piece;
      const start = rotatePoint(
        { x: element.x1, y: element.y1 },
        center,
        angle,
      );
      const bent = rotatePoint(control, center, angle);
      const along = (point: Point) => {
        let nearest = 0;
        let best = Infinity;
        for (let i = 0; i <= 400; i++) {
          const away = distance(curveAt(start, bent, tip, i / 400), point);
          if (away < best) [best, nearest] = [away, i / 400];
        }
        return nearest;
      };
      const middle = (along(first) + along(last)) / 2;
      return withBend(
        piece,
        bendThrough(first, last, curveAt(start, bent, tip, middle)),
      );
    }
    return {
      ...style,
      type: "polyline",
      x: 0,
      y: 0,
      points: simplify(
        points.map(({ x, y }) => ({ x, y })),
        0.05,
      ),
    };
  });
}

function pathBounds(points: Point[], pad: number): Bounds {
  return {
    minX: Math.min(...points.map((p) => p.x)) - pad,
    minY: Math.min(...points.map((p) => p.y)) - pad,
    maxX: Math.max(...points.map((p) => p.x)) + pad,
    maxY: Math.max(...points.map((p) => p.y)) + pad,
  };
}
function overlap(a: Bounds, b: Bounds) {
  return (
    a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
  );
}
function pathDistance(p: Point, path: Point[]) {
  if (path.length === 1) return distance(p, path[0]!);
  let d = Infinity;
  for (const [a, b] of edges(path)) d = Math.min(d, pointSegment(p, a, b));
  return d;
}

/** Splits a stroke against the full swept eraser path, including fast pointer moves. */
export function splitFreehand(
  points: Point[],
  trajectory: Point[],
  eraserRadius: number,
  strokeWidth: number,
): Point[][] {
  if (!points.length) return [];
  const threshold = eraserRadius + strokeWidth / 2;
  const output: Point[][] = [];
  let current: Point[] = [];
  const append = (p: Point) => {
    if (!current.length || distance(current.at(-1)!, p) > 0.01) current.push(p);
  };
  const sample = (a: Point, b: Point, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    pressure:
      (a.pressure ?? 0.5) + ((b.pressure ?? 0.5) - (a.pressure ?? 0.5)) * t,
  });
  if (points.length === 1)
    return pathDistance(points[0]!, trajectory) > threshold
      ? [[points[0]!]]
      : [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!,
      steps = Math.max(
        1,
        Math.ceil(distance(a, b) / Math.max(0.5, threshold * 0.45)),
      );
    for (let step = 0; step <= steps; step++) {
      const t = step / steps,
        p = sample(a, b, t),
        outside = pathDistance(p, trajectory) > threshold;
      if (outside) append(p);
      else if (current.length) {
        if (current.length >= 2) output.push(current);
        current = [];
      }
    }
    if (pathDistance(b, trajectory) <= threshold && current.length) {
      if (current.length >= 2) output.push(current);
      current = [];
    }
  }
  if (current.length >= 2) output.push(current);
  return output;
}
