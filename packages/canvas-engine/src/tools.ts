import type { Point } from "./elements.js";

export type ToolPoint = {
  x: number;
  y: number;
  pressure: number;
  time: number;
};

export class FreehandBuilder {
  private points: ToolPoint[] = [];
  private previousAt = 0;
  constructor(
    private zoom: () => number,
    private maxPoints = 8192,
  ) {}
  add(point: ToolPoint, pointerType: string) {
    const last = this.points.at(-1);
    let pressure = point.pressure;
    if (pointerType === "mouse" && last) {
      const speed =
        (Math.hypot(point.x - last.x, point.y - last.y) * this.zoom()) /
        Math.max(1, point.time - this.previousAt);
      pressure = Math.max(0.18, Math.min(0.72, 0.68 - speed * 0.08));
    }
    // Raw speed and pen pressure are noisy, which makes the outline lumpy.
    if (last) pressure = last.pressure + (pressure - last.pressure) * 0.35;
    if (
      last &&
      Math.hypot(point.x - last.x, point.y - last.y) <
        Math.max(0.25, 0.7 / this.zoom())
    )
      return;
    this.previousAt = point.time;
    if (this.points.length >= this.maxPoints) return;
    // Trailing slightly behind the pointer removes hand jitter; finish() closes the gap.
    const follow = last ? 0.6 : 1;
    this.points.push({
      ...point,
      x: last ? last.x + (point.x - last.x) * follow : point.x,
      y: last ? last.y + (point.y - last.y) * follow : point.y,
      pressure,
    });
  }
  finish(point: ToolPoint) {
    const last = this.points.at(-1);
    if (last && Math.hypot(point.x - last.x, point.y - last.y) > 0.01)
      this.points.push({ ...point, pressure: last.pressure });
  }
  getPoints(): Point[] {
    return simplify(
      this.points.map(({ x, y, pressure }) => ({ x, y, pressure })),
      Math.min(0.5, 0.2 / this.zoom()),
    );
  }
  getRawPoints(): Point[] {
    return this.points;
  }
  clear() {
    this.points.length = 0;
    this.previousAt = 0;
  }
}

export function simplify(points: Point[], tolerance: number) {
  if (points.length < 3) return points.slice();
  const radial: Point[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!,
      last = radial.at(-1)!;
    if (Math.hypot(p.x - last.x, p.y - last.y) >= tolerance) radial.push(p);
  }
  radial.push(points.at(-1)!);
  const keep = new Uint8Array(radial.length);
  keep[0] = keep[radial.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, radial.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let max = tolerance,
      index = -1;
    const p = radial[a]!,
      q = radial[b]!;
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(radial[i]!, p, q);
      if (d > max) {
        max = d;
        index = i;
      }
    }
    if (index >= 0) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return radial.filter((_, i) => keep[i] === 1);
}

function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    l = dx * dx + dy * dy;
  if (!l) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function traceFreehand(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  width: number,
) {
  if (!points.length) return;
  const cached = freehandPaths.get(points);
  const path =
    cached?.length === points.length && cached.width === width
      ? cached.path
      : buildFreehandPath(points, width);
  freehandPaths.set(points, { length: points.length, width, path });
  ctx.fillStyle = ctx.strokeStyle;
  ctx.fill(path);
}

const freehandPaths = new WeakMap<
  Point[],
  { length: number; width: number; path: Path2D }
>();

type PathSink = {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(x1: number, y1: number, x: number, y: number): void;
  closePath(): void;
  circle(x: number, y: number, radius: number): void;
};

function traceFreehandOutline(points: Point[], width: number, sink: PathSink) {
  const radiusAt = (p: Point) =>
    (width * (0.35 + (p.pressure ?? 0.5) * 0.65)) / 2;
  if (points.length === 1) {
    sink.circle(points[0]!.x, points[0]!.y, radiusAt(points[0]!));
    return;
  }
  const tracePart = (points: Point[]) => {
    const left: Point[] = [],
      right: Point[] = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!,
        before = points[Math.max(0, i - 1)]!,
        after = points[Math.min(points.length - 1, i + 1)]!,
        dx = after.x - before.x,
        dy = after.y - before.y,
        len = Math.hypot(dx, dy) || 1,
        r = radiusAt(p);
      left.push({ x: p.x - (dy / len) * r, y: p.y + (dx / len) * r });
      right.push({ x: p.x + (dy / len) * r, y: p.y - (dx / len) * r });
    }
    const outline = [...left, ...right.reverse()];
    const count = outline.length;
    const start = towards(outline, 0, 1, width);
    sink.moveTo(start.x, start.y);
    for (let i = 1; i <= count; i++) {
      const index = i % count;
      const enter = towards(outline, index, index - 1, width);
      const exit = towards(outline, index, index + 1, width);
      sink.lineTo(enter.x, enter.y);
      sink.quadraticCurveTo(
        outline[index]!.x,
        outline[index]!.y,
        exit.x,
        exit.y,
      );
    }
    sink.closePath();
  };
  // Offsetting thins the stroke at sharp turns, so those get a round join.
  // A narrow bend can also turn back in small steps.
  const turns: number[] = [];
  let first: Point | null = null;
  let last: Point | null = null;
  for (let i = 0; i < points.length - 1; i++) {
    const x = points[i + 1]!.x - points[i]!.x,
      y = points[i + 1]!.y - points[i]!.y,
      length = Math.hypot(x, y);
    if (!length) continue;
    const heading = { x: x / length, y: y / length };
    const along = (other: Point) => heading.x * other.x + heading.y * other.y;
    if (first && last && (along(last) < 0.7 || along(first) < 0)) {
      turns.push(i);
      first = null;
    }
    first ??= heading;
    last = heading;
  }
  // One outline around a stroke that turns back over itself would cancel
  // itself out there and leave a hole, so each part gets its own.
  const ends = [0, ...turns, points.length - 1];
  for (let part = 1; part < ends.length; part++)
    tracePart(points.slice(ends[part - 1]!, ends[part]! + 1));
  const joins = ends.map((index) => points[index]!);

  for (const p of joins) sink.circle(p.x, p.y, radiusAt(p));
}

/** Cosine of the turn at b: 1 when a, b and c are in line. */
function straightness(a: Point, b: Point, c: Point) {
  const x1 = b.x - a.x,
    y1 = b.y - a.y,
    x2 = c.x - b.x,
    y2 = c.y - b.y;
  const length = Math.hypot(x1, y1) * Math.hypot(x2, y2);
  return length ? (x1 * x2 + y1 * y2) / length : 1;
}

/**
 * Where the curve around one outline point begins or ends. Gentle bends are
 * smoothed across the whole segment; corners only near the corner itself.
 */
function towards(
  outline: Point[],
  index: number,
  neighbor: number,
  width: number,
) {
  const at = (i: number) => outline[(i + outline.length) % outline.length]!;
  const p = at(index),
    q = at(neighbor);
  const half = Math.hypot(q.x - p.x, q.y - p.y) / 2;
  if (!half) return p;
  const gentle = straightness(at(index - 1), p, at(index + 1)) > 0.85;
  const t = (gentle ? half : Math.min(half, width / 4)) / (half * 2);
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
}

function buildFreehandPath(points: Point[], width: number) {
  const path = new Path2D();
  traceFreehandOutline(points, width, {
    moveTo: (x, y) => path.moveTo(x, y),
    lineTo: (x, y) => path.lineTo(x, y),
    quadraticCurveTo: (x1, y1, x, y) => path.quadraticCurveTo(x1, y1, x, y),
    closePath: () => path.closePath(),
    circle: (x, y, radius) => {
      path.moveTo(x + radius, y);
      // Same direction as the outline; the opposite one would cut a hole.
      path.arc(x, y, radius, 0, Math.PI * 2, true);
    },
  });
  return path;
}

export function freehandPathData(points: Point[], width: number) {
  const parts: string[] = [];
  const n = (value: number) => Math.round(value * 100) / 100;
  if (points.length)
    traceFreehandOutline(points, width, {
      moveTo: (x, y) => parts.push(`M${n(x)} ${n(y)}`),
      lineTo: (x, y) => parts.push(`L${n(x)} ${n(y)}`),
      quadraticCurveTo: (x1, y1, x, y) =>
        parts.push(`Q${n(x1)} ${n(y1)} ${n(x)} ${n(y)}`),
      closePath: () => parts.push("Z"),
      circle: (x, y, radius) => {
        const r = n(radius);
        parts.push(
          `M${n(x + radius)} ${n(y)}A${r} ${r} 0 1 0 ${n(x - radius)} ${n(y)}A${r} ${r} 0 1 0 ${n(x + radius)} ${n(y)}Z`,
        );
      },
    });
  return parts.join("");
}
