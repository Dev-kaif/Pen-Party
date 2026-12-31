import type { CanvasElement } from "./elements.js";
import type { Point } from "./elements.js";
import { mathematicalSegments } from "./math.js";
import { measureText } from "./text.js";
import { linePoints } from "./curve.js";

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

/** Bounds of the geometry itself: no rotation and no stroke padding. */
export function geometryBoundsOf(element: CanvasElement): Bounds {
  let xs: number[];
  let ys: number[];
  switch (element.type) {
    case "rectangle":
    case "image":
      xs = [element.x, element.x + element.width];
      ys = [element.y, element.y + element.height];
      break;
    case "circle":
      xs = [element.x - element.radiusX, element.x + element.radiusX];
      ys = [element.y - element.radiusY, element.y + element.radiusY];
      break;
    case "line":
    case "arrow": {
      const points = linePoints(element);
      xs = points.map((point) => point.x);
      ys = points.map((point) => point.y);
      break;
    }
    case "triangle":
      xs = [element.x1, element.x2, element.x3];
      ys = [element.y1, element.y2, element.y3];
      break;
    case "vectorPath": {
      const coords = element.commands.flatMap((command) => {
        if (command.command === "Z") return [];
        if (command.command === "C")
          return [
            command.x,
            command.y,
            command.x1,
            command.y1,
            command.x2,
            command.y2,
          ];
        if (command.command === "Q")
          return [command.x, command.y, command.x1, command.y1];
        return [command.x, command.y];
      });
      xs = coords
        .filter((_, index) => index % 2 === 0)
        .map((x) => x + element.x);
      ys = coords
        .filter((_, index) => index % 2 === 1)
        .map((y) => y + element.y);
      if (!xs.length) xs = [element.x];
      if (!ys.length) ys = [element.y];
      break;
    }
    case "mathematical": {
      const points = mathematicalSegments(element).flat();
      xs = points.map((point) => point.x);
      ys = points.map((point) => point.y);
      if (!xs.length) xs = [element.x];
      if (!ys.length) ys = [element.y];
      break;
    }
    case "polygon":
    case "polyline":
      xs = element.points.map((point) => point.x + element.x);
      ys = element.points.map((point) => point.y + element.y);
      if (!xs.length) xs = [element.x];
      if (!ys.length) ys = [element.y];
      break;
    case "freehand":
    case "eraser":
      xs = element.points.map((p) => p.x);
      ys = element.points.map((p) => p.y);
      if (!xs.length) xs = [0];
      if (!ys.length) ys = [0];
      break;
    case "text": {
      const { width, height, fontSize } = measureText(element);
      xs =
        element.textAlign === "center"
          ? [element.x - width / 2, element.x + width / 2]
          : element.textAlign === "end" || element.textAlign === "right"
            ? [element.x - width, element.x]
            : [element.x, element.x + width];
      ys = [element.y - fontSize, element.y - fontSize + height];
      break;
    }
    default: {
      // Saved by a newer version, of a kind that is not known here.
      const { x = 0, y = 0 } = element as { x?: number; y?: number };
      xs = [x];
      ys = [y];
    }
  }
  // Loops instead of Math.min(...xs): long strokes would overflow the call stack.
  const bounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  for (const x of xs) {
    if (x < bounds.minX) bounds.minX = x;
    if (x > bounds.maxX) bounds.maxX = x;
  }
  for (const y of ys) {
    if (y < bounds.minY) bounds.minY = y;
    if (y > bounds.maxY) bounds.maxY = y;
  }
  return bounds;
}

function baseBoundsOf(element: CanvasElement): Bounds {
  const bounds = geometryBoundsOf(element);
  const pad =
    Math.max(
      element.strokeWidth ??
        ("size" in element ? element.size : undefined) ??
        0,
      1,
    ) / 2;
  return {
    minX: bounds.minX - pad,
    minY: bounds.minY - pad,
    maxX: bounds.maxX + pad,
    maxY: bounds.maxY + pad,
  };
}

export function centerOf(bounds: Bounds): Point {
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  };
}

export function unionBounds(items: Iterable<Bounds>): Bounds | null {
  let result: Bounds | null = null;
  for (const item of items) {
    if (!result)
      result = {
        minX: item.minX,
        minY: item.minY,
        maxX: item.maxX,
        maxY: item.maxY,
      };
    else {
      result.minX = Math.min(result.minX, item.minX);
      result.minY = Math.min(result.minY, item.minY);
      result.maxX = Math.max(result.maxX, item.maxX);
      result.maxY = Math.max(result.maxY, item.maxY);
    }
  }
  return result;
}

export function rotatePoint<T extends Point>(
  point: T,
  center: Point,
  angle: number,
): T {
  if (!angle) return point;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const dx = point.x - center.x,
    dy = point.y - center.y;
  return {
    ...point,
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export function boundsOf(element: CanvasElement): Bounds {
  const unrotated = baseBoundsOf(element);
  if (!element.rotation) return unrotated;
  const cx = (unrotated.minX + unrotated.maxX) / 2;
  const cy = (unrotated.minY + unrotated.maxY) / 2;
  const cos = Math.cos(element.rotation);
  const sin = Math.sin(element.rotation);
  const corners = [
    [unrotated.minX, unrotated.minY],
    [unrotated.maxX, unrotated.minY],
    [unrotated.maxX, unrotated.maxY],
    [unrotated.minX, unrotated.maxY],
  ].map(([x, y]) => ({
    x: cx + (x! - cx) * cos - (y! - cy) * sin,
    y: cy + (x! - cx) * sin + (y! - cy) * cos,
  }));
  return {
    minX: Math.min(...corners.map((p) => p.x)),
    minY: Math.min(...corners.map((p) => p.y)),
    maxX: Math.max(...corners.map((p) => p.x)),
    maxY: Math.max(...corners.map((p) => p.y)),
  };
}

export function intersects(a: Bounds, b: Bounds) {
  return (
    a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
  );
}

const CURVE_STEPS = 16;

function vectorPathOutline(
  element: Extract<CanvasElement, { type: "vectorPath" }>,
): Point[][] {
  const paths: Point[][] = [];
  let path: Point[] = [];
  let start: Point = { x: element.x, y: element.y };
  let current = start;
  const at = (x: number, y: number) => ({ x: element.x + x, y: element.y + y });
  const extend = (point: Point) => {
    if (!path.length) {
      path = [current];
      paths.push(path);
    }
    path.push(point);
  };
  for (const command of element.commands) {
    if (command.command === "M") {
      start = current = at(command.x, command.y);
      path = [];
      continue;
    }
    if (command.command === "Z") {
      extend(start);
      current = start;
      path = [];
      continue;
    }
    const end = at(command.x, command.y);
    if (command.command === "L") extend(end);
    else {
      const from = current;
      const c1 = at(command.x1, command.y1);
      const c2 = command.command === "C" ? at(command.x2, command.y2) : c1;
      for (let step = 1; step <= CURVE_STEPS; step++) {
        const t = step / CURVE_STEPS,
          u = 1 - t;
        const mix = (a: number, b: number, c: number, d: number) =>
          command.command === "Q"
            ? u * u * a + 2 * u * t * b + t * t * d
            : u * u * u * a +
              3 * u * u * t * b +
              3 * u * t * t * c +
              t * t * t * d;
        extend({
          x: mix(from.x, c1.x, c2.x, end.x),
          y: mix(from.y, c1.y, c2.y, end.y),
        });
      }
    }
    current = end;
  }
  return paths;
}

/** Flattens an element to polylines in its own unrotated coordinates. */
export function outlineOf(element: CanvasElement): Point[][] {
  switch (element.type) {
    case "line":
    case "arrow":
      return [linePoints(element)];
    case "triangle":
      return [
        [
          { x: element.x1, y: element.y1 },
          { x: element.x2, y: element.y2 },
          { x: element.x3, y: element.y3 },
          { x: element.x1, y: element.y1 },
        ],
      ];
    case "circle":
      return [
        Array.from({ length: 65 }, (_, i) => ({
          x: element.x + element.radiusX * Math.cos((i * Math.PI) / 32),
          y: element.y + element.radiusY * Math.sin((i * Math.PI) / 32),
        })),
      ];
    case "polygon":
    case "polyline": {
      const points = element.points.map((point) => ({
        x: point.x + element.x,
        y: point.y + element.y,
      }));
      if (element.type === "polygon" && points.length > 2)
        points.push(points[0]!);
      return [points];
    }
    case "vectorPath":
      return vectorPathOutline(element);
    case "mathematical":
      return mathematicalSegments(element);
    case "freehand":
    case "eraser":
      return [element.points];
    default: {
      const b = geometryBoundsOf(element);
      return [
        [
          { x: b.minX, y: b.minY },
          { x: b.maxX, y: b.minY },
          { x: b.maxX, y: b.maxY },
          { x: b.minX, y: b.maxY },
          { x: b.minX, y: b.minY },
        ],
      ];
    }
  }
}

/** Whether pointing at the inside of an element counts as touching it. */
export function isSolid(element: CanvasElement) {
  if (element.type === "text" || element.type === "image") return true;
  return (
    !!element.fillColor &&
    ["rectangle", "circle", "triangle", "polygon", "vectorPath"].includes(
      element.type,
    )
  );
}

export function outlineContains(outline: Point[][], point: Point) {
  let inside = false;
  for (const path of outline)
    for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
      const a = path[i]!,
        b = path[j]!;
      if (
        a.y > point.y !== b.y > point.y &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
      )
        inside = !inside;
    }
  return inside;
}

export function distanceToSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
    : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

export function hitTest(
  element: CanvasElement,
  x: number,
  y: number,
  tolerance = 6,
) {
  const bounds = baseBoundsOf(element);
  const point = rotatePoint(
    { x, y },
    centerOf(bounds),
    -(element.rotation ?? 0),
  );
  if (
    point.x < bounds.minX - tolerance ||
    point.x > bounds.maxX + tolerance ||
    point.y < bounds.minY - tolerance ||
    point.y > bounds.maxY + tolerance
  )
    return false;
  const outline = outlineOf(element);
  if (isSolid(element) && outlineContains(outline, point)) return true;
  const reach =
    tolerance +
    (element.strokeWidth ??
      ("size" in element ? element.size : undefined) ??
      1) /
      2;
  return outline.some((path) =>
    path.length === 1
      ? Math.hypot(point.x - path[0]!.x, point.y - path[0]!.y) <= reach
      : path.some(
          (end, i) =>
            i > 0 && distanceToSegment(point, path[i - 1]!, end) <= reach,
        ),
  );
}
