import type { CanvasElement, Point } from "./elements.js";
import {
  boundsOf,
  centerOf,
  distanceToSegment,
  geometryBoundsOf,
  rotatePoint,
  unionBounds,
  type Bounds,
} from "./geometry.js";
import { fontSizeOf } from "./text.js";
import { bendThrough, middleOf, withBend } from "./curve.js";

export type SelectionHandle =
  | "nw"
  | "n"
  | "ne"
  | "e"
  | "se"
  | "s"
  | "sw"
  | "w"
  | "rotate"
  | "start"
  | "middle"
  | "end";

/**
 * The box drawn around a selection. A single rotated element keeps its own
 * rotated frame; several elements share one upright frame. Lines and arrows
 * expose their two endpoints, and the middle to bend them by, instead of a box.
 */
export type SelectionFrame = {
  bounds: Bounds;
  rotation: number;
  center: Point;
  /** How far the stroke reaches past the bounds. Only affects how it looks. */
  outset?: number;
  endpoints?: [Point, Point];
  middle?: Point;
};

export function selectionFrame(
  elements: readonly CanvasElement[],
): SelectionFrame | null {
  if (!elements.length) return null;
  if (elements.length === 1) {
    const element = elements[0]!;
    const bounds = geometryBoundsOf(element);
    const center = centerOf(bounds);
    const rotation = element.rotation ?? 0;
    return {
      bounds,
      rotation,
      center,
      outset: strokeOutset(element),
      ...(element.type === "line" || element.type === "arrow"
        ? {
            endpoints: [
              rotatePoint({ x: element.x1, y: element.y1 }, center, rotation),
              rotatePoint({ x: element.x2, y: element.y2 }, center, rotation),
            ] as [Point, Point],
            middle: rotatePoint(middleOf(element), center, rotation),
          }
        : {}),
    };
  }
  const bounds = unionBounds(elements.map(boundsOf))!;
  return { bounds, rotation: 0, center: centerOf(bounds) };
}

function strokeOutset(element: CanvasElement) {
  if (element.type === "text" || element.type === "image") return 0;
  const upright = boundsOf({ ...element, rotation: 0 });
  return geometryBoundsOf(element).minX - upright.minX;
}

// Selection sizes are in screen pixels, whatever the zoom.
/** Visual gap between the content and its selection box. */
const FRAME_GAP = 8;
/** From the top of the box to the center of the rotate handle. */
const ROTATE_LIFT = 24;
/** Half the side of the square around a handle that reacts to a press. */
const HANDLE_REACH = { mouse: 12, touch: 22 };

/** The box as drawn: clear of the content and its stroke. */
export function frameBox(frame: SelectionFrame, zoom = 1): Bounds {
  const gap = FRAME_GAP / Math.max(zoom, 0.01) + (frame.outset ?? 0);
  return {
    minX: frame.bounds.minX - gap,
    minY: frame.bounds.minY - gap,
    maxX: frame.bounds.maxX + gap,
    maxY: frame.bounds.maxY + gap,
  };
}

export function frameHandles(frame: SelectionFrame, zoom = 1) {
  const scale = Math.max(zoom, 0.01);
  if (frame.endpoints) {
    const [start, end] = frame.endpoints;
    const middle = frame.middle ?? start;
    // Short lines have no room for it between their ends.
    const roomy = [start, end].every(
      ({ x, y }) => Math.hypot(middle.x - x, middle.y - y) * scale >= 24,
    );
    return [
      { handle: "start" as const, ...start },
      { handle: "end" as const, ...end },
      ...(roomy ? [{ handle: "middle" as const, ...middle }] : []),
    ];
  }
  const { minX, minY, maxX, maxY } = frameBox(frame, zoom);
  return [
    { handle: "nw" as const, x: minX, y: minY },
    { handle: "ne" as const, x: maxX, y: minY },
    { handle: "se" as const, x: maxX, y: maxY },
    { handle: "sw" as const, x: minX, y: maxY },
    {
      handle: "rotate" as const,
      x: (minX + maxX) / 2,
      y: minY - ROTATE_LIFT / scale,
    },
  ].map((item) => rotatePoint(item, frame.center, frame.rotation));
}

export function hitFrameHandle(
  frame: SelectionFrame,
  point: Point,
  zoom = 1,
  touch = false,
): SelectionHandle | null {
  const scale = Math.max(zoom, 0.01);
  const reach = (touch ? HANDLE_REACH.touch : HANDLE_REACH.mouse) / scale;
  const handles = frameHandles(frame, zoom);
  // The areas are squares that turn with the box, like the handles themselves.
  const nearest = handles
    .map(({ handle, x, y }) => {
      const away = rotatePoint(
        { x: point.x - x, y: point.y - y },
        { x: 0, y: 0 },
        -frame.rotation,
      );
      return {
        handle,
        inside: Math.max(Math.abs(away.x), Math.abs(away.y)) <= reach,
        distance: Math.hypot(away.x, away.y),
      };
    })
    .filter(({ inside }) => inside)
    // Where areas overlap, corners come before the rotate handle.
    .sort(
      (a, b) =>
        Number(a.handle === "rotate") - Number(b.handle === "rotate") ||
        a.distance - b.distance,
    )[0];
  if (nearest) return nearest.handle;
  if (frame.endpoints) return null;
  const [nw, ne, se, sw] = handles as Point[] as [Point, Point, Point, Point];
  const width = frame.bounds.maxX - frame.bounds.minX;
  const height = frame.bounds.maxY - frame.bounds.minY;
  const edge = (touch ? 12 : 5) / scale;
  const roomy = 28 / scale;
  // On small selections the edges would leave nothing to grab for moving.
  if (width > roomy) {
    if (distanceToSegment(point, nw, ne) <= edge) return "n";
    if (distanceToSegment(point, sw, se) <= edge) return "s";
  }
  if (height > roomy) {
    if (distanceToSegment(point, ne, se) <= edge) return "e";
    if (distanceToSegment(point, nw, sw) <= edge) return "w";
  }
  return null;
}

/** Whether a point is inside the selection box, for dragging hollow shapes. */
export function frameContains(frame: SelectionFrame, point: Point) {
  if (frame.endpoints) return false;
  const local = rotatePoint(point, frame.center, -frame.rotation);
  return (
    local.x >= frame.bounds.minX &&
    local.x <= frame.bounds.maxX &&
    local.y >= frame.bounds.minY &&
    local.y <= frame.bounds.maxY
  );
}

export function resizeFrame(
  frame: SelectionFrame,
  handle: SelectionHandle,
  start: Point,
  point: Point,
  options: {
    proportional?: boolean;
    fromCenter?: boolean;
    minSize?: number;
  } = {},
): Bounds {
  const from = rotatePoint(start, frame.center, -frame.rotation);
  const to = rotatePoint(point, frame.center, -frame.rotation);
  const { minX, minY, maxX, maxY } = frame.bounds;
  const width = Math.max(maxX - minX, 0.001);
  const height = Math.max(maxY - minY, 0.001);
  const min = options.minSize ?? 1;
  const reach = options.fromCenter ? 2 : 1;
  const west = handle.includes("w"),
    east = handle.includes("e"),
    north = handle.includes("n"),
    south = handle.includes("s");
  let nextWidth = width;
  let nextHeight = height;
  if (east) nextWidth += (to.x - from.x) * reach;
  if (west) nextWidth -= (to.x - from.x) * reach;
  if (south) nextHeight += (to.y - from.y) * reach;
  if (north) nextHeight -= (to.y - from.y) * reach;
  if (options.proportional) {
    const scaleX = nextWidth / width;
    const scaleY = nextHeight / height;
    const scale = Math.max(
      min / Math.max(width, height),
      !(east || west)
        ? scaleY
        : !(north || south)
          ? scaleX
          : Math.max(scaleX, scaleY),
    );
    nextWidth = width * scale;
    nextHeight = height * scale;
  } else {
    if (east || west) nextWidth = Math.max(min, nextWidth);
    if (north || south) nextHeight = Math.max(min, nextHeight);
  }
  const place = (
    low: number,
    high: number,
    size: number,
    dragsLow: boolean,
    dragsHigh: boolean,
  ): [number, number] => {
    if (options.fromCenter || (!dragsLow && !dragsHigh)) {
      const middle = (low + high) / 2;
      return [middle - size / 2, middle + size / 2];
    }
    return dragsLow ? [high - size, high] : [low, low + size];
  };
  const [x1, x2] = place(minX, maxX, nextWidth, west, east);
  const [y1, y2] = place(minY, maxY, nextHeight, north, south);
  return { minX: x1, minY: y1, maxX: x2, maxY: y2 };
}

/** Resizes one element with its selection, keeping the opposite side in place. */
export function resizeInFrame(
  element: CanvasElement,
  frame: SelectionFrame,
  target: Bounds,
): CanvasElement {
  if (!frame.rotation) return resizeElement(element, frame.bounds, target);
  const upright = resizeElement(
    { ...element, rotation: 0 },
    frame.bounds,
    target,
  );
  // Rotation is applied around the element's own center, and resizing moved it.
  const center = centerOf(geometryBoundsOf(upright));
  const world = rotatePoint(center, frame.center, frame.rotation);
  return {
    ...translateElement(upright, world.x - center.x, world.y - center.y),
    rotation: frame.rotation,
  };
}

/** Moves one end of a line or arrow. Any rotation is folded into the points. */
export function moveEndpoint(
  element: CanvasElement,
  handle: "start" | "end",
  point: Point,
): CanvasElement {
  if (element.type !== "line" && element.type !== "arrow") return element;
  const [start, end] = selectionFrame([element])!.endpoints!;
  const a = handle === "start" ? point : start;
  const b = handle === "end" ? point : end;
  return { ...element, x1: a.x, y1: a.y, x2: b.x, y2: b.y, rotation: 0 };
}

export function translateElement(
  element: CanvasElement,
  dx: number,
  dy: number,
): CanvasElement {
  // Nested data is replaced, never mutated, so a shallow copy is enough.
  const copy = { ...element };
  if ("points" in copy) {
    copy.points = copy.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
  } else if ("x1" in copy && "x2" in copy && !("x3" in copy)) {
    copy.x1 += dx;
    copy.x2 += dx;
    copy.y1 += dy;
    copy.y2 += dy;
  } else if ("x3" in copy) {
    copy.x1 += dx;
    copy.x2 += dx;
    copy.x3 += dx;
    copy.y1 += dy;
    copy.y2 += dy;
    copy.y3 += dy;
  } else {
    copy.x = (copy.x ?? 0) + dx;
    copy.y = (copy.y ?? 0) + dy;
  }
  return copy;
}

export function resizeElement(
  element: CanvasElement,
  before: Bounds,
  after: Bounds,
): CanvasElement {
  // A flat selection (a straight stroke, say) has no extent to scale from.
  const ratio = (next: number, previous: number) =>
    previous < 0.01 ? 1 : next / previous;
  const sx = ratio(after.maxX - after.minX, before.maxX - before.minX);
  const sy = ratio(after.maxY - after.minY, before.maxY - before.minY);
  const map = (x: number, y: number) => ({
    x: after.minX + (x - before.minX) * sx,
    y: after.minY + (y - before.minY) * sy,
  });
  const copy = { ...element };
  if (copy.type === "polygon" || copy.type === "polyline") {
    // These points are relative to the element position.
    const { x, y } = copy;
    const origin = map(x, y);
    copy.x = origin.x;
    copy.y = origin.y;
    copy.points = copy.points.map((p) => {
      const point = map(x + p.x, y + p.y);
      return { ...p, x: point.x - origin.x, y: point.y - origin.y };
    });
  } else if ("points" in copy) {
    copy.points = copy.points.map((p) => ({ ...p, ...map(p.x, p.y) }));
  } else if (copy.type === "vectorPath") {
    const origin = map(copy.x, copy.y);
    copy.x = origin.x;
    copy.y = origin.y;
    copy.commands = copy.commands.map((command) => {
      if (command.command === "Z") return command;
      const end = map(
        (element.x ?? 0) + command.x,
        (element.y ?? 0) + command.y,
      );
      const next = { ...command, x: end.x - origin.x, y: end.y - origin.y };
      if (command.command === "Q" || command.command === "C") {
        const control1 = map(
          (element.x ?? 0) + command.x1,
          (element.y ?? 0) + command.y1,
        );
        Object.assign(next, {
          x1: control1.x - origin.x,
          y1: control1.y - origin.y,
        });
      }
      if (command.command === "C") {
        const control2 = map(
          (element.x ?? 0) + command.x2,
          (element.y ?? 0) + command.y2,
        );
        Object.assign(next, {
          x2: control2.x - origin.x,
          y2: control2.y - origin.y,
        });
      }
      return next;
    });
  } else if (copy.type === "mathematical") {
    const origin = map(copy.x, copy.y);
    copy.x = origin.x;
    copy.y = origin.y;
    copy.definition = {
      ...copy.definition,
      settings: {
        ...copy.definition.settings,
        scale:
          (copy.definition.settings.scale ?? 30) *
          Math.max(Math.abs(sx), Math.abs(sy)),
      },
    };
  } else if ("x1" in copy && "x2" in copy && !("x3" in copy)) {
    const a = map(copy.x1, copy.y1),
      b = map(copy.x2, copy.y2);
    const middle = middleOf(copy);
    const next = { ...copy, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    return copy.bend
      ? withBend(next, bendThrough(a, b, map(middle.x, middle.y)))
      : next;
  } else if ("x3" in copy) {
    const a = map(copy.x1, copy.y1),
      b = map(copy.x2, copy.y2),
      c = map(copy.x3, copy.y3);
    copy.x1 = a.x;
    copy.y1 = a.y;
    copy.x2 = b.x;
    copy.y2 = b.y;
    copy.x3 = c.x;
    copy.y3 = c.y;
  } else if (copy.type === "circle") {
    const center = map(copy.x ?? 0, copy.y ?? 0);
    copy.x = center.x;
    copy.y = center.y;
    copy.radiusX *= Math.abs(sx);
    copy.radiusY *= Math.abs(sy);
  } else if (copy.type === "rectangle" || copy.type === "image") {
    const x = copy.x ?? 0;
    const y = copy.y ?? 0;
    const width = copy.width ?? 0;
    const height = copy.height ?? 0;
    const a = map(x, y),
      b = map(x + width, y + height);
    copy.x = Math.min(a.x, b.x);
    copy.y = Math.min(a.y, b.y);
    copy.width = Math.abs(b.x - a.x);
    copy.height = Math.abs(b.y - a.y);
  } else {
    const point = map(element.x ?? 0, element.y ?? 0);
    copy.x = point.x;
    copy.y = point.y;
    if (copy.type === "text") {
      // Anchor on the box, not the baseline, so the top edge stays put.
      const box = geometryBoundsOf(element);
      const scale = Math.max(Math.abs(sx), Math.abs(sy));
      copy.fontSize = Math.max(1, fontSizeOf(copy) * scale);
      const corner = map(box.minX, box.minY);
      const next = geometryBoundsOf(copy);
      copy.x += corner.x - next.minX;
      copy.y += corner.y - next.minY;
    }
  }
  return copy;
}

export function rotateElement(
  element: CanvasElement,
  center: Point,
  radians: number,
): CanvasElement {
  const ownCenter = centerOf(geometryBoundsOf(element));
  const dx = ownCenter.x - center.x,
    dy = ownCenter.y - center.y;
  const c = Math.cos(radians),
    s = Math.sin(radians);
  const nextCenter = {
    x: center.x + dx * c - dy * s,
    y: center.y + dx * s + dy * c,
  };
  const copy = translateElement(
    element,
    nextCenter.x - ownCenter.x,
    nextCenter.y - ownCenter.y,
  );
  copy.rotation = (copy.rotation ?? 0) + radians;
  return copy;
}

export type ElementChange = {
  id: string;
  before: CanvasElement | null;
  after: CanvasElement | null;
};
export type HistoryEntry = { label: string; changes: ElementChange[] };

/** Bounded operation history; callers commit entries only after server acknowledgement. */
export class CommandHistory {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  constructor(private readonly limit = 100) {}
  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }
  push(entry: HistoryEntry) {
    if (!entry.changes.length) return;
    this.undoStack.push(entry);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }
  takeUndo() {
    return this.undoStack.pop() ?? null;
  }
  takeRedo() {
    return this.redoStack.pop() ?? null;
  }
  commitUndo(entry: HistoryEntry) {
    this.redoStack.push(entry);
  }
  commitRedo(entry: HistoryEntry) {
    this.undoStack.push(entry);
  }
  invalidate(ids: Iterable<string>) {
    const touched = new Set(ids);
    this.undoStack = this.undoStack.filter(
      (entry) => !entry.changes.some((change) => touched.has(change.id)),
    );
    this.redoStack = this.redoStack.filter(
      (entry) => !entry.changes.some((change) => touched.has(change.id)),
    );
  }
  restoreUndo(entry: HistoryEntry) {
    this.undoStack.push(entry);
  }
  restoreRedo(entry: HistoryEntry) {
    this.redoStack.push(entry);
  }
}
