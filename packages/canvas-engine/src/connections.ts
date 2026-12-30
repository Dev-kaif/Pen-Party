import type {
  CanvasElement,
  ElementBinding,
  PathCommand,
  Point,
} from "./elements.js";
import {
  boundsOf,
  centerOf,
  distanceToSegment,
  geometryBoundsOf,
  outlineContains,
  outlineOf,
  rotatePoint,
  type Bounds,
} from "./geometry.js";
import { selectionFrame, translateElement } from "./manipulation.js";
import type { Scene } from "./scene.js";
import {
  bendThrough,
  controlOf,
  curveAt,
  middleOf,
  withBend,
  type Line as Arrow,
} from "./curve.js";

type Path = Extract<CanvasElement, { type: "vectorPath" }>;
type Lookup = (id: string) => CanvasElement | null | undefined;

/** Space left between the tip of an arrow and the shape it points at. */
const GAP = 5;
const ENDS = ["startBinding", "endBinding"] as const;
const ATTACHABLE = new Set<CanvasElement["type"]>([
  "rectangle",
  "circle",
  "triangle",
  "polygon",
  "image",
  "text",
]);

const areaOf = ({ minX, minY, maxX, maxY }: Bounds) =>
  (maxX - minX) * (maxY - minY);

const gapOf = (shape: CanvasElement) =>
  GAP + (shape.type === "text" ? 0 : (shape.strokeWidth ?? 1) / 2);

function bindingOf(
  element: CanvasElement,
  end: (typeof ENDS)[number],
): ElementBinding | undefined {
  const binding = element[end];
  // Drawings can come from the clipboard or other clients.
  return typeof binding?.id === "string" &&
    Number.isFinite(binding.x) &&
    Number.isFinite(binding.y)
    ? binding
    : undefined;
}

/** Ids of the shapes an element is attached to. */
export function attachedTo(element: CanvasElement): string[] {
  return ENDS.flatMap((end) => bindingOf(element, end)?.id ?? []);
}

/** A copy that no longer follows any shape. */
export function detach<T extends CanvasElement>(element: T): T {
  if (!element.startBinding && !element.endBinding) return element;
  const copy = { ...element };
  delete copy.startBinding;
  delete copy.endBinding;
  return copy;
}

/** The outline of an element where it is on the canvas, rotation included. */
export function worldOutline(element: CanvasElement): Point[][] {
  const center = centerOf(geometryBoundsOf(element));
  return outlineOf(element).map((path) =>
    path.map((point) => rotatePoint(point, center, element.rotation ?? 0)),
  );
}

/** A binding is a place in the shape's own box, so it scales and turns along. */
function anchorOf(shape: CanvasElement, { x, y }: ElementBinding): Point {
  const box = geometryBoundsOf(shape);
  return rotatePoint(
    {
      x: box.minX + (box.maxX - box.minX) * x,
      y: box.minY + (box.maxY - box.minY) * y,
    },
    centerOf(box),
    shape.rotation ?? 0,
  );
}

function bindingAt(shape: CanvasElement, point: Point): ElementBinding {
  const box = geometryBoundsOf(shape);
  const local = rotatePoint(point, centerOf(box), -(shape.rotation ?? 0));
  const part = (value: number, low: number, high: number) =>
    high - low > 0.001 ? (value - low) / (high - low) : 0.5;
  return {
    id: shape.id,
    x: part(local.x, box.minX, box.maxX),
    y: part(local.y, box.minY, box.maxY),
  };
}

/** The shape an arrow ending at a point would attach to. */
export function attachmentTarget(
  scene: Scene,
  point: Point,
  tolerance: number,
  /** The other end. Arrows drawn inside a shape do not attach to it. */
  other?: Point,
): CanvasElement | undefined {
  const reach = Math.max(tolerance, GAP * 2);
  const found = scene
    .query({
      minX: point.x - reach,
      minY: point.y - reach,
      maxX: point.x + reach,
      maxY: point.y + reach,
    })
    .filter((shape) => {
      if (!ATTACHABLE.has(shape.type)) return false;
      const outline = worldOutline(shape);
      if (other && outlineContains(outline, other)) return false;
      const near = Math.max(tolerance, gapOf(shape) + 2);
      return (
        outlineContains(outline, point) ||
        outline.some((path) =>
          path.some(
            (to, i) =>
              i > 0 && distanceToSegment(point, path[i - 1]!, to) <= near,
          ),
        )
      );
    })
    .map((shape) => ({ shape, area: areaOf(boundsOf(shape)) }))
    .sort((a, b) => a.area - b.area);
  const first = found[0];
  if (first?.shape.type !== "text") return first?.shape;
  // The label of a box stands for the box.
  const box = found.find(
    ({ shape, area }) =>
      shape.type !== "text" &&
      ((shape.groupId && shape.groupId === first.shape.groupId) ||
        area < first.area * 12) &&
      outlineContains(worldOutline(shape), centerOf(boundsOf(first.shape))),
  );
  return (box ?? first).shape;
}

/** Keeps the direction of the arrow: it aims where its line passes the middle. */
function aimAt(
  shape: CanvasElement,
  from: Point,
  to: Point,
  snap: boolean,
): ElementBinding {
  const center = centerOf(geometryBoundsOf(shape));
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(
        0,
        ((center.x - from.x) * dx + (center.y - from.y) * dy) / length,
      )
    : 0;
  const passing = length
    ? { x: from.x + dx * t, y: from.y + dy * t }
    : { ...center };
  const outline = worldOutline(shape);
  const toward = (part: number) => ({
    x: center.x + (passing.x - center.x) * part,
    y: center.y + (passing.y - center.y) * part,
  });
  let part = 1;
  while (part > 0 && !outlineContains(outline, toward(part))) part -= 0.05;
  const binding = bindingAt(
    shape,
    toward(part === 1 ? 1 : Math.max(0, part * 0.9)),
  );
  return snap &&
    Math.abs(binding.x - 0.5) < 0.1 &&
    Math.abs(binding.y - 0.5) < 0.1
    ? { id: shape.id, x: 0.5, y: 0.5 }
    : binding;
}

/** Where a line toward a point inside a shape first meets its outline. */
function edgePoint(
  shape: CanvasElement,
  from: Point,
  aim: Point,
  gap: number,
): Point {
  const dx = aim.x - from.x,
    dy = aim.y - from.y;
  let first = Infinity;
  for (const path of worldOutline(shape))
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!,
        b = path[i]!;
      const ex = b.x - a.x,
        ey = b.y - a.y;
      const cross = dx * ey - dy * ex;
      if (Math.abs(cross) < 1e-9) continue;
      const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / cross;
      const u = ((a.x - from.x) * dy - (a.y - from.y) * dx) / cross;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < first) first = t;
    }
  if (first === Infinity) return aim;
  const t = Math.max(0, first - gap / Math.hypot(dx, dy));
  return { x: from.x + dx * t, y: from.y + dy * t };
}

const isNear = (a: Point, b: Point, distance = 1e-6) =>
  Math.abs(a.x - b.x) <= distance && Math.abs(a.y - b.y) <= distance;

/** Where a curve that starts inside a shape gets clear of it. */
function leavePoint(
  shape: CanvasElement,
  gap: number,
  at: (t: number) => Point,
): Point {
  const outline = worldOutline(shape);
  const isClear = (point: Point) =>
    !outlineContains(outline, point) &&
    outline.every((path) =>
      path.every(
        (to, i) => !i || distanceToSegment(point, path[i - 1]!, to) >= gap,
      ),
    );
  const steps = 48;
  for (let step = 1; step <= steps; step++) {
    if (!isClear(at(step / steps))) continue;
    let inside = (step - 1) / steps,
      outside = step / steps;
    for (let i = 0; i < 20; i++) {
      const t = (inside + outside) / 2;
      if (isClear(at(t))) outside = t;
      else inside = t;
    }
    return at(outside);
  }
  return at(0);
}

type End = { shape: CanvasElement; aim: Point } | null;

/**
 * The ends of a bent arrow. Its bend depends on where the ends are and the
 * other way around, so both are worked out in a few rounds.
 */
function fitCurve(
  arrow: Arrow,
  from: End,
  to: End,
  a: Point,
  b: Point,
  through?: Point,
): [Point, Point] {
  let start = a;
  let end = b;
  for (let round = 0; round < 24; round++) {
    const middle =
      through ??
      middleOf({ ...arrow, x1: start.x, y1: start.y, x2: end.x, y2: end.y });
    const control = {
      x: 2 * middle.x - (start.x + end.x) / 2,
      y: 2 * middle.y - (start.y + end.y) / 2,
    };
    const nextStart = from
      ? leavePoint(from.shape, gapOf(from.shape), (t) =>
          curveAt(a, control, b, t),
        )
      : a;
    const nextEnd = to
      ? leavePoint(to.shape, gapOf(to.shape), (t) => curveAt(b, control, a, t))
      : b;
    const settled =
      isNear(nextStart, start, 1e-4) && isNear(nextEnd, end, 1e-4);
    start = nextStart;
    end = nextEnd;
    if (settled) break;
  }
  return [start, end];
}

/**
 * Stretches an arrow so that its attached ends touch their shapes. With a
 * point to go through, the arrow is bent to pass it.
 */
function fitArrow(arrow: Arrow, get: Lookup, through?: Point): Arrow {
  const [oldStart, oldEnd] = selectionFrame([arrow])!.endpoints!;
  const find = (end: (typeof ENDS)[number]) => {
    const binding = bindingOf(arrow, end);
    const shape = binding && get(binding.id);
    return shape ? { shape, aim: anchorOf(shape, binding) } : null;
  };
  const from = find("startBinding");
  const to = find("endBinding");
  if (!from && !to)
    return through
      ? withBend(arrow, bendThrough(oldStart, oldEnd, through))
      : arrow;
  const a = from?.aim ?? oldStart;
  const b = to?.aim ?? oldEnd;
  let start = a;
  let end = b;
  // Shapes that are too close or overlap leave no room for the gap.
  if (through || arrow.bend)
    [start, end] = fitCurve(arrow, from, to, a, b, through);
  else
    for (const gap of [1, 0]) {
      const s = from ? edgePoint(from.shape, b, a, gapOf(from.shape) * gap) : a;
      const e = to ? edgePoint(to.shape, a, b, gapOf(to.shape) * gap) : b;
      if ((e.x - s.x) * (b.x - a.x) + (e.y - s.y) * (b.y - a.y) > 1) {
        start = s;
        end = e;
        break;
      }
    }
  if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return arrow;
  if (through) arrow = withBend(arrow, bendThrough(start, end, through));
  else if (isNear(start, oldStart) && isNear(end, oldEnd)) return arrow;
  return {
    ...arrow,
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    rotation: 0,
  };
}

/** Bends a line so it passes a point, or straightens it when that is close. */
export function bendLine(
  line: Arrow,
  point: Point,
  scene: Scene,
  /** How close to the straight line the point still counts as on it. */
  tolerance: number,
): Arrow {
  const [start, end] = selectionFrame([line])!.endpoints!;
  const get: Lookup = (id) => scene.get(id);
  const straight = fitArrow(
    withBend(
      { ...line, x1: start.x, y1: start.y, x2: end.x, y2: end.y, rotation: 0 },
      undefined,
    ),
    get,
  );
  const a = { x: straight.x1, y: straight.y1 };
  const b = { x: straight.x2, y: straight.y2 };
  return distanceToSegment(point, a, b) <= tolerance
    ? straight
    : fitArrow(straight, get, point);
}

/** Attaches the ends of an arrow to the shapes they are on. */
export function attachArrow(
  arrow: Arrow,
  scene: Scene,
  {
    tolerance,
    keep,
    snap = true,
    disabled = false,
  }: {
    tolerance: number;
    /** An end that stays as it is, attached or not. */
    keep?: "start" | "end";
    /** Aims for the middle of a shape when already close to it. */
    snap?: boolean;
    disabled?: boolean;
  },
): Arrow {
  let [start, end] = selectionFrame([arrow])!.endpoints!;
  const next: Arrow = {
    ...detach(arrow),
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    rotation: 0,
  };
  const kept = keep && bindingOf(arrow, `${keep}Binding`);
  const keptShape = kept && scene.get(kept.id);
  if (keptShape) {
    next[`${keep!}Binding`] = kept;
    if (keep === "start") start = anchorOf(keptShape, kept);
    else end = anchorOf(keptShape, kept);
  }
  if (!disabled) {
    const from =
      keep === "start"
        ? undefined
        : attachmentTarget(scene, start, tolerance, end);
    const to =
      keep === "end"
        ? undefined
        : attachmentTarget(scene, end, tolerance, start);
    if (from && from.id !== (to ?? keptShape)?.id)
      next.startBinding = aimAt(from, controlOf(next) ?? end, start, snap);
    if (to && to.id !== (from ?? keptShape)?.id)
      next.endBinding = aimAt(to, controlOf(next) ?? start, end, snap);
  }
  return fitArrow(next, (id) => scene.get(id));
}

/** Both ends of a connector path. An arrow head is its last three commands. */
function pathEnds(path: Path) {
  const { commands } = path;
  const last = commands.length - 1;
  const head =
    last > 3 &&
    commands[last - 2]!.command === "M" &&
    commands[last - 1]!.command === "L" &&
    commands[last]!.command === "L";
  const at = (index: number) => {
    const command = commands[index];
    return command && command.command !== "Z"
      ? { x: path.x + command.x, y: path.y + command.y }
      : null;
  };
  return {
    start: at(0),
    end: at(head ? last - 1 : last),
    body: head ? last - 2 : last + 1,
  };
}

function mapPath(
  path: Path,
  move: (point: Point, index: number, role: "start" | "end") => Point,
): Path {
  const at = (
    x: number,
    y: number,
    index: number,
    role: "start" | "end" = "end",
  ) => {
    const next = move({ x: x + path.x, y: y + path.y }, index, role);
    return { x: next.x - path.x, y: next.y - path.y };
  };
  return {
    ...path,
    commands: path.commands.map((command, i): PathCommand => {
      if (command.command === "Z") return command;
      const end = at(command.x, command.y, i);
      if (command.command === "Q") {
        const one = at(command.x1, command.y1, i, "start");
        return { ...command, ...end, x1: one.x, y1: one.y };
      }
      if (command.command === "C") {
        const one = at(command.x1, command.y1, i, "start");
        const two = at(command.x2, command.y2, i);
        return {
          ...command,
          ...end,
          x1: one.x,
          y1: one.y,
          x2: two.x,
          y2: two.y,
        };
      }
      return { ...command, ...end };
    }),
  };
}

/** How far along the path each command ends, from 0 to 1. */
function progressOf(path: Path, body: number) {
  let previous: Point | null = null;
  let total = 0;
  const lengths = path.commands.map((command, i) => {
    if (command.command === "Z") return total;
    // Gaps count as well: they are where a label interrupts the line.
    if (previous && i < body)
      total += Math.hypot(command.x - previous.x, command.y - previous.y);
    previous = command;
    return total;
  });
  const progress = lengths.map((length, i) =>
    i >= body || !total ? 1 : length / total,
  );
  const { commands } = path;
  // The gap around a label keeps its size, so both of its sides move alike.
  for (let i = 1; i < body; i++)
    if (commands[i]!.command === "M")
      progress[i] = progress[i - 1] = (progress[i]! + progress[i - 1]!) / 2;
  // Short straight pieces at the shapes stay straight.
  if (body > 2) {
    if (commands[1]!.command === "L" && progress[1]! < 0.3) progress[1] = 0;
    if (commands[body - 1]!.command === "L" && progress[body - 2]! > 0.7)
      progress[body - 2] = 1;
  }
  return progress;
}

/**
 * Bends a connector so its ends stay on their shapes. Every joint moves by a
 * mix of both ends and handles move with their joint, so the line keeps
 * leaving and entering the shapes in the same direction.
 */
function fitPath(path: Path, get: Lookup): Path {
  const target = (end: (typeof ENDS)[number]) => {
    const binding = bindingOf(path, end);
    const shape = binding && get(binding.id);
    return shape ? anchorOf(shape, binding) : null;
  };
  const start = target("startBinding");
  const end = target("endBinding");
  if (!start && !end) return path;
  const center = centerOf(geometryBoundsOf(path));
  const rotation = path.rotation ?? 0;
  const upright = rotation
    ? {
        ...mapPath(path, (point) => rotatePoint(point, center, rotation)),
        rotation: 0,
      }
    : path;
  const ends = pathEnds(upright);
  if (!ends.start || !ends.end) return path;
  const shift = (from: Point, to: Point | null) =>
    to ? { x: to.x - from.x, y: to.y - from.y } : { x: 0, y: 0 };
  const a = shift(ends.start, start);
  const b = shift(ends.end, end);
  if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return path;
  const still = { x: 0, y: 0 };
  if (isNear(a, still, 0.01) && isNear(b, still, 0.01)) return path;
  // Straight pieces become curves that look the same until they are bent.
  let previous: Point = still;
  const flexible: Path = {
    ...upright,
    commands: upright.commands.map((command, i): PathCommand => {
      if (command.command === "Z") return command;
      const from = previous;
      previous = command;
      if (command.command !== "L" || i >= ends.body) return command;
      const middle = {
        x: (from.x + command.x) / 2,
        y: (from.y + command.y) / 2,
      };
      return {
        command: "C",
        x1: middle.x,
        y1: middle.y,
        x2: middle.x,
        y2: middle.y,
        x: command.x,
        y: command.y,
      };
    }),
  };
  const progress = progressOf(upright, ends.body);
  return mapPath(flexible, (point, index, role) => {
    const t = progress[role === "start" ? Math.max(0, index - 1) : index]!;
    return {
      x: point.x + a.x + (b.x - a.x) * t,
      y: point.y + a.y + (b.y - a.y) * t,
    };
  });
}

/** Moves the label of a connector along with the part of the line it is on. */
function moveLabel(label: CanvasElement, before: Path, after: Path) {
  const old = pathEnds(before);
  const next = pathEnds(after);
  if (!old.start || !old.end || !next.start || !next.end) return label;
  const spot = centerOf(boundsOf(label));
  const progress = progressOf(before, old.body);
  let nearest = Infinity;
  let t = 0.5;
  let previous: Point | null = null;
  before.commands.forEach((command, i) => {
    if (command.command === "Z" || i >= old.body) return;
    const to = { x: before.x + command.x, y: before.y + command.y };
    if (previous) {
      const distance = distanceToSegment(spot, previous, to);
      if (distance < nearest) {
        nearest = distance;
        const length = Math.hypot(to.x - previous.x, to.y - previous.y);
        const along = Math.hypot(spot.x - previous.x, spot.y - previous.y);
        const part = length ? Math.min(1, along / length) : 0;
        t = progress[i - 1]! + (progress[i]! - progress[i - 1]!) * part;
      }
    }
    previous = to;
  });
  const mix = (axis: "x" | "y") =>
    (next.start![axis] - old.start![axis]) * (1 - t) +
    (next.end![axis] - old.end![axis]) * t;
  return translateElement(label, mix("x"), mix("y"));
}

/**
 * Adds everything that has to follow a set of changes: attached arrows and
 * connectors, and their labels. Deleted shapes (null) let go of their arrows,
 * which stay where they are.
 */
export function withConnections(
  scene: Scene,
  changed: ReadonlyMap<string, CanvasElement | null>,
): Map<string, CanvasElement | null> {
  const result = new Map(changed);
  const get: Lookup = (id) =>
    changed.has(id) ? changed.get(id) : scene.get(id);
  const bent = new Map<string, [Path, Path]>();
  const fit = (element: CanvasElement) => {
    if (element.type !== "arrow" && element.type !== "vectorPath") return;
    const ids = attachedTo(element);
    if (!ids.length) return;
    if (!changed.has(element.id) && !ids.some((id) => changed.has(id))) return;
    let next = element;
    for (const end of ENDS)
      if (changed.get(next[end]?.id ?? "") === null) {
        next = { ...next };
        delete next[end];
      }
    next =
      next.type === "vectorPath" ? fitPath(next, get) : fitArrow(next, get);
    if (next === element) return;
    result.set(element.id, next);
  };
  for (const element of changed.values()) if (element) fit(element);
  const all = scene.all();
  for (const element of all) if (!changed.has(element.id)) fit(element);
  for (const [id, after] of result) {
    const before = scene.get(id);
    if (before?.type === "vectorPath" && after?.type === "vectorPath")
      if (before.commands !== after.commands && attachedTo(before).length)
        bent.set(id, [before, after]);
  }
  if (bent.size)
    for (const label of all) {
      const line = label.connectorId && bent.get(label.connectorId);
      if (line && !changed.has(label.id))
        result.set(label.id, moveLabel(label, ...line));
    }
  return result;
}

/** Copies with new ids. Links between the copies are kept, others are cut. */
export function withNewIds(
  elements: readonly CanvasElement[],
  createId: () => string = () => crypto.randomUUID(),
): CanvasElement[] {
  const ids = new Map<string, string>();
  const copies = elements.map((element) => {
    const id = createId();
    if (element.id) ids.set(element.id, id);
    return { ...element, id };
  });
  for (const copy of copies) {
    for (const end of ENDS) {
      const binding = copy[end];
      if (!binding) continue;
      const id = ids.get(binding.id);
      if (id) copy[end] = { ...binding, id };
      else delete copy[end];
    }
    if (copy.connectorId) {
      const id = ids.get(copy.connectorId);
      if (id) copy.connectorId = id;
      else delete copy.connectorId;
    }
  }
  return copies;
}

/** Attaches a finished connector path to the shapes at its ends. */
export function attachPath(
  path: Path,
  from: CanvasElement,
  to: CanvasElement,
): Path {
  const { start, end } = pathEnds(path);
  if (!start || !end) return path;
  return {
    ...path,
    startBinding: bindingAt(from, start),
    endBinding: bindingAt(to, end),
  };
}
