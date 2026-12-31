import { inkAdditions } from "./background.js";
import {
  placeCallouts,
  readRegion,
  isAt,
  visiblePoint,
  type Callout,
} from "./callouts.js";
import {
  covers,
  frameOf,
  isCrossed,
  lettersOf,
  moveClear,
  placeBeside,
  sidesOf,
  straighten,
  type EditedShape,
  type Side,
} from "./edit.js";
import type { CanvasElement, Point } from "./elements.js";
import {
  boundsOf,
  centerOf,
  outlineOf,
  rotatePoint,
  unionBounds,
  type Bounds,
} from "./geometry.js";
import { translateElement } from "./manipulation.js";

/*
 * Texts, arrows and angle marks that the AI only names, with the parts and
 * corners they belong to. Where exactly they go is worked out here: models are
 * bad at coordinates.
 */

export type Placement = {
  /** Ids of shapes that go away. */
  remove: string[];
  texts: { text: string; replaces?: string; beside?: string }[];
  arrows: {
    id: string;
    from: string;
    /** A part or corner it points at. */
    to?: string;
    /** "up", "s1.a>s1.b" along a side, or "off s1.a-s1.b" straight away from it. */
    way?: string;
    label?: string;
  }[];
  angles: { at: string; label?: string }[];
};

type Arrow = CanvasElement & Record<"x1" | "y1" | "x2" | "y2", number>;

const LETTERS = "abcdefgh";
const LINE_LENGTH = 42;
const INK = "#ffffff";

const minus = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
const unit = ({ x, y }: Point) => {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
};

/** The corners of a shape made of straight sides, or none. */
function cornersOf(element: CanvasElement) {
  if (["text", "image", "mathematical", "eraser"].includes(element.type))
    return { points: [], closed: false };
  const paths = outlineOf(element).filter((path) => path.length > 1);
  const bounds = boundsOf(element);
  const size = Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  if (paths.length !== 1 || !size) return { points: [], closed: false };
  const path = paths[0]!;
  const start = path[0]!;
  const end = path.at(-1)!;
  const closed =
    path.length > 3 && Math.hypot(end.x - start.x, end.y - start.y) < size / 50;
  const tolerance = element.type === "freehand" ? size / 18 : size / 60;
  let points = straighten([...path], tolerance);
  if (closed) points = points.slice(0, -1);
  if (points.length > LETTERS.length) return { points: [], closed };
  const middle = centerOf(
    unionBounds([
      {
        minX: Math.min(...path.map(({ x }) => x)),
        minY: Math.min(...path.map(({ y }) => y)),
        maxX: Math.max(...path.map(({ x }) => x)),
        maxY: Math.max(...path.map(({ y }) => y)),
      },
    ])!,
  );
  return {
    points: points.map(({ x, y }) =>
      rotatePoint({ x, y }, middle, element.rotation ?? 0),
    ),
    closed,
  };
}

/** The neighbours of a corner, when it has two. */
function sidesAt(
  { points, closed }: ReturnType<typeof cornersOf>,
  index: number,
) {
  const before = points[index - 1] ?? (closed ? points.at(-1) : undefined);
  const after = points[index + 1] ?? (closed ? points[0] : undefined);
  return before && after ? ([before, after] as const) : null;
}

function angleAt(corner: Point, [before, after]: readonly [Point, Point]) {
  const [a, b] = [unit(minus(before, corner)), unit(minus(after, corner))];
  return Math.acos(Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y)));
}

const toDegrees = (angle: number) => Math.round((angle * 180) / Math.PI);

/** The parts of a drawing with their corners, as the AI refers to them. */
export function describeParts(elements: readonly CanvasElement[]) {
  const { canvas, scale } = frameOf(elements);
  const paint = ({ type, fillColor, strokeColor }: CanvasElement) =>
    type === "image" || type === "mathematical"
      ? ""
      : `, ${fillColor && fillColor !== "none" ? `filled ${fillColor}` : `outline ${strokeColor ?? INK}`}`;
  const place = ({ x, y }: Point) =>
    `(${Math.round((x - canvas.minX) * scale)},${Math.round((y - canvas.minY) * scale)})`;
  return elements
    .flatMap((element, index) => {
      if (element.type === "eraser") return [];
      const id = `s${index + 1}`;
      const box = boundsOf(element);
      const at = `${paint(element)} at ${place(centerOf(box))}, ${Math.round((box.maxX - box.minX) * scale)} wide, ${Math.round((box.maxY - box.minY) * scale)} high`;
      if (element.type === "text")
        return [`${id} text ${JSON.stringify(element.content)}${at}`];
      const corners = cornersOf(element);
      const { points, closed } = corners;
      if (points.length < 2) return [`${id} ${element.type}${at}`];
      const names = points.map((point, i) => {
        const sides = sidesAt(corners, i);
        return `${id}.${LETTERS[i]}${place(point)}${sides ? ` ${toDegrees(angleAt(point, sides))}°` : ""}`;
      });
      const sides = points.flatMap((point, i) => {
        const next = points[i + 1] ?? (closed ? points[0] : undefined);
        if (!next) return [];
        const { x, y } = unit(minus(next, point));
        const [a, b] = [LETTERS[i], LETTERS[(i + 1) % points.length]];
        return `${a}-${b} ${Math.abs(y) < 0.05 ? "level" : Math.abs(x) < 0.05 ? "upright" : `sloping, ${y < 0 ? b : a} is higher`}`;
      });
      return [
        `${id} ${element.type}, ${closed ? "closed" : "open"}${paint(element)}, corners ${names.join(" ")}; sides ${sides.join(", ")}`,
      ];
    })
    .join("\n");
}

const WAYS: Record<string, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** Long texts would run across the canvas in a single line. */
export function wrapText(text: string) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines.at(-1)!;
    if (last && last.length + word.length >= LINE_LENGTH) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines.join("\n");
}

const middleValue = (values: number[], otherwise: number) =>
  values.sort((a, b) => a - b)[values.length >> 1] ?? otherwise;

/**
 * Draws what was planned. `base` is what is to become of the drawing already.
 * Throws with everything that is wrong, so that the AI can correct it.
 */
export function placeAdditions(
  elements: readonly CanvasElement[],
  plan: Placement,
  base: readonly EditedShape[] = elements.map((_, keep) => ({ keep })),
): EditedShape[] {
  const { drawing, text: fontSize } = frameOf(elements);
  const problems: string[] = [];
  const side = Math.max(
    drawing.maxX - drawing.minX,
    drawing.maxY - drawing.minY,
  );
  const strokeWidth = middleValue(
    elements.flatMap(({ type, strokeWidth }) =>
      type !== "text" && strokeWidth ? [strokeWidth] : [],
    ),
    2,
  );
  let made = 0;
  const nextId = () => `added-${++made}`;

  const indexOf = (id: string) => {
    const index = /^s\d+$/.test(id) ? Number(id.slice(1)) - 1 : -1;
    return elements[index] ? index : -1;
  };
  const arrows = new Map<string, Arrow>();

  /** A part such as "s2", several as "s2+s3", or a corner such as "s1.a". */
  const find = (reference: string) => {
    const corner = /^(s\d+)\.([a-h])$/.exec(reference.trim());
    if (corner) {
      const element = elements[indexOf(corner[1]!)];
      const corners = element && cornersOf(element);
      const point = corners?.points[LETTERS.indexOf(corner[2]!)];
      return element && corners && point ? { point, corners, element } : null;
    }
    const parts = (readRegion(reference)?.parts ?? reference)
      .split("+")
      .flatMap((id) => elements[indexOf(id.trim())] ?? []);
    const bounds = unionBounds(parts.map(boundsOf));
    return bounds ? { bounds, parts, point: centerOf(bounds) } : null;
  };

  const removed = new Set<number>();
  for (const id of plan.remove) {
    const index = indexOf(id);
    const type = elements[index]?.type;
    if (type && type !== "image" && type !== "mathematical") removed.add(index);
  }
  const replaced = new Map<number, CanvasElement>();
  const newTexts: { element: CanvasElement; beside?: string }[] = [];
  const written = new Set(
    elements.flatMap((element, index) =>
      element.type === "text" && !removed.has(index) ? [element.content] : [],
    ),
  );
  for (const { label } of plan.angles) if (label) written.add(label);
  const addText = (content: string, beside?: string) => {
    // Models like to repeat what is there already.
    if (!content || written.has(content)) return;
    written.add(content);
    const size = drawing;
    newTexts.push({
      beside,
      element: {
        id: nextId(),
        type: "text",
        x: size.minX,
        y: size.maxY,
        content: wrapText(content),
        fontSize,
        strokeColor: INK,
      },
    });
  };

  const marks: CanvasElement[] = [];
  for (const { id, from, to, way = "", label } of plan.arrows) {
    const start = find(from);
    if (!start) {
      problems.push(`Arrow ${id} starts at "${from}", which does not exist.`);
      continue;
    }
    const target = to ? find(to) : null;
    const along = /^(s\d+\.[a-h])\s*>\s*(s\d+\.[a-h])$/.exec(way.trim());
    const off = /^off\s+(s\d+\.[a-h])\s*-\s*(s\d+\.[a-h])$/.exec(way.trim());
    const [a, b] = [along ?? off].flatMap((match) =>
      match ? [find(match[1]!)?.point, find(match[2]!)?.point] : [],
    );
    let direction = WAYS[way.trim().toLowerCase()];
    if (target) direction = unit(minus(target.point, start.point));
    else if (a && b) {
      direction = unit(minus(b, a));
      if (off) {
        const normal = { x: direction.y, y: -direction.x };
        const offset = minus(start.point, a);
        const above = offset.x * normal.x + offset.y * normal.y;
        const flip = Math.abs(above) > side / 1000 ? above < 0 : normal.y > 0;
        direction = flip ? { x: -normal.x, y: -normal.y } : normal;
      }
    }
    if (
      !direction ||
      !Number.isFinite(direction.x) ||
      !(direction.x || direction.y)
    ) {
      problems.push(
        `Arrow ${id} needs "to" with an existing part or corner, or "way" as up, down, left, right, "s1.a>s1.b" or "off s1.a-s1.b" with corners that exist.`,
      );
      continue;
    }
    /** How far it is from the middle of something to its edge. */
    const edge = (bounds: Bounds | undefined) =>
      bounds
        ? Math.min(
            (bounds.maxX - bounds.minX) / 2 / Math.abs(direction.x),
            (bounds.maxY - bounds.minY) / 2 / Math.abs(direction.y),
          )
        : 0;
    const gap = strokeWidth * 2;
    const begin = edge(start.bounds) + gap;
    const distance = target
      ? Math.hypot(
          target.point.x - start.point.x,
          target.point.y - start.point.y,
        ) -
        edge(target.bounds) -
        gap
      : begin + Math.min(Math.max(fontSize * 3.5, side * 0.14), side * 0.3);
    if (distance - begin < strokeWidth * 3) {
      problems.push(`Arrow ${id} has no room between its two ends.`);
      continue;
    }
    const arrow: Arrow = {
      id: nextId(),
      type: "arrow",
      x1: start.point.x + direction.x * begin,
      y1: start.point.y + direction.y * begin,
      x2: start.point.x + direction.x * distance,
      y2: start.point.y + direction.y * distance,
      strokeColor: INK,
      strokeWidth,
    };
    arrows.set(id, arrow);
    marks.push(arrow);
    if (label) {
      // The same name can stand at several arrows, and in the texts.
      written.delete(label);
      addText(label, id);
    }
  }

  const angleLabels: { element: CanvasElement; corner: Point; way: Point }[] =
    [];
  for (const { at, label } of plan.angles) {
    const corner = find(at);
    const sides =
      corner?.corners &&
      sidesAt(corner.corners, corner.corners.points.indexOf(corner.point));
    if (!corner || !sides) {
      problems.push(`There is no angle at "${at}".`);
      continue;
    }
    const [one, two] = sides.map((point) =>
      unit(minus(point, corner.point)),
    ) as [Point, Point];
    const shortest = Math.min(
      ...sides.map((point) =>
        Math.hypot(point.x - corner.point.x, point.y - corner.point.y),
      ),
    );
    const angle = angleAt(corner.point, sides);
    const radius = Math.min(fontSize * 1.6, shortest * 0.35);
    const { x, y } = corner.point;
    const from = { x: x + one.x * radius, y: y + one.y * radius };
    const till = { x: x + two.x * radius, y: y + two.y * radius };
    const isRight = Math.abs(toDegrees(angle) - 90) <= 1;
    const pull = (4 / 3) * Math.tan(angle / 4) * radius;
    // Along the round, at right angles to each side and towards the other.
    const turn = (side: Point, other: Point) => {
      const dot = side.x * other.x + side.y * other.y;
      return unit({ x: other.x - side.x * dot, y: other.y - side.y * dot });
    };
    const [t1, t2] = [turn(one, two), turn(two, one)];
    marks.push({
      id: nextId(),
      type: "vectorPath",
      x: 0,
      y: 0,
      commands: [
        { command: "M", ...from },
        ...(isRight
          ? ([
              {
                command: "L",
                x: from.x + two.x * radius,
                y: from.y + two.y * radius,
              },
              { command: "L", ...till },
            ] as const)
          : ([
              {
                command: "C",
                x1: from.x + t1.x * pull,
                y1: from.y + t1.y * pull,
                x2: till.x + t2.x * pull,
                y2: till.y + t2.y * pull,
                ...till,
              },
            ] as const)),
      ],
      strokeColor: INK,
      strokeWidth: strokeWidth * 0.75,
    });
    if (label)
      angleLabels.push({
        element: {
          id: nextId(),
          type: "text",
          x,
          y,
          content: label,
          fontSize,
          strokeColor: INK,
        },
        corner: corner.point,
        way: unit({ x: one.x + two.x, y: one.y + two.y }),
      });
  }

  for (const { text, replaces, beside } of plan.texts) {
    const index = replaces ? indexOf(replaces) : -1;
    const old = elements[index];
    if (old?.type === "text") {
      removed.delete(index);
      written.delete(old.content);
      written.add(text);
      replaced.set(index, { ...old, content: wrapText(text) });
    } else addText(text, beside);
  }
  if (problems.length) throw new Error(problems.join(" "));

  // What everything new has to keep clear of.
  const settled: CanvasElement[] = [];
  for (const [index, element] of replaced) {
    const before = boundsOf(elements[index]!);
    const after = boundsOf(element);
    const grown = after.maxY - before.maxY;
    // The lines of a list below a text that got longer make room for it.
    if (grown > 0)
      elements.forEach((original, at) => {
        const other = replaced.get(at) ?? original;
        const box = boundsOf(other);
        if (
          at === index ||
          removed.has(at) ||
          other.type !== "text" ||
          Math.abs(box.minX - before.minX) > fontSize * 2 ||
          box.minY < (before.minY + before.maxY) / 2
        )
          return;
        replaced.set(at, translateElement(other, 0, grown));
      });
  }
  const isReplaced = (shape: EditedShape) => {
    const index = "keep" in shape ? shape.keep : shape.instead;
    return index !== undefined && replaced.has(index);
  };
  const around = base.flatMap((shape) =>
    isReplaced(shape) || ("keep" in shape && removed.has(shape.keep))
      ? []
      : "keep" in shape
        ? (elements[shape.keep] ?? [])
        : [shape.element],
  );
  settled.push(...around, ...marks);
  for (const [index, element] of replaced) {
    const clear = moveClear(element, settled);
    replaced.set(index, clear);
    settled.push(clear);
  }
  const added = [...marks];
  const settle = (element: CanvasElement) => {
    settled.push(element);
    added.push(element);
  };
  for (const { element, corner, way } of angleLabels) {
    const at = (distance: number) => {
      const from = centerOf(boundsOf(element));
      return translateElement(
        element,
        corner.x + way.x * distance - from.x,
        corner.y + way.y * distance - from.y,
      );
    };
    // Inside of the angle where there is room, or else behind the corner.
    const options = [2.4, 3, 3.6, 4.4, 5.2, -1.4, -2, -2.8].map((step) =>
      at(step * fontSize),
    );
    settle(
      options.find((option) => !isCrossed(lettersOf(option), settled)) ??
        moveClear(options[0]!, settled),
    );
  }
  // Labels go right beside their parts. The ones without room get an arrow, and
  // so do all others when that happens a lot.
  const pointed: (Callout & {
    index: number;
    parts: CanvasElement[];
    isFree: boolean;
  })[] = [];
  const inside = new Set<number>();
  const taken: CanvasElement[] = [];
  newTexts.forEach(({ element, beside }, index) => {
    const region = beside && !arrows.has(beside) ? readRegion(beside) : null;
    const part = region && find(region.parts);
    if (!region || !part?.parts) return;
    if (region.isInside) {
      const center = centerOf(boundsOf(element));
      const middle = translateElement(
        element,
        part.point.x - center.x,
        part.point.y - center.y,
      );
      const { minX, maxX } = boundsOf(middle);
      if (
        minX > part.bounds.minX &&
        maxX < part.bounds.maxX &&
        !isCrossed(lettersOf(middle), [...settled, ...taken])
      ) {
        inside.add(index);
        taken.push(middle);
        return;
      }
    }
    const others = [...settled, ...taken];
    const near = placeBeside(element, sidesOf(part.bounds), others, [0.4, 1]);
    const isFree =
      (region.isWhole || region.isInside) &&
      !covers(boundsOf(near), others) &&
      part.parts.some((shape) => isAt(near, shape, fontSize * 1.3));
    if (isFree) taken.push(near);
    pointed.push({
      index,
      text: element,
      parts: part.parts,
      target: visiblePoint(part.parts, elements, region),
      isFree,
    });
  });
  const crowded = pointed.filter(({ isFree }) => !isFree);
  const callouts =
    crowded.length > 2
      ? pointed
      : crowded.filter(({ text, parts }) => {
          // A single one can also stand a little further away.
          const others = [...settled, ...taken];
          const bounds = unionBounds(parts.map(boundsOf))!;
          const near = placeBeside(text, sidesOf(bounds), others);
          return (
            isCrossed(lettersOf(near), others) ||
            !parts.some((part) => isAt(near, part, fontSize * 2.5))
          );
        });
  newTexts.forEach(({ element }, index) => {
    const middle = taken.find(({ id }) => id === element.id);
    if (middle && inside.has(index)) settle(middle);
  });
  const outside = placeCallouts(callouts, settled, fontSize, nextId);
  settled.push(...outside);
  for (const [index, { element, beside }] of newTexts.entries()) {
    if (
      inside.has(index) ||
      callouts.some((callout) => callout.index === index)
    )
      continue;
    const arrow = beside ? arrows.get(beside) : undefined;
    const part = beside && !arrow ? find(beside) : null;
    let sides: Side[];
    if (arrow) {
      // At the tip first, as the start is mostly crowded.
      const way = unit({ x: arrow.x2 - arrow.x1, y: arrow.y2 - arrow.y1 });
      const tip = { x: arrow.x2, y: arrow.y2 };
      sides = [{ from: tip, to: way }, ...sidesOf(boundsOf(arrow), arrow)];
    } else if (part?.bounds) sides = sidesOf(part.bounds);
    else if (part) {
      const inside = centerOf(boundsOf(part.element!));
      const away = unit(minus(part.point, inside));
      sides = [
        { from: part.point, to: away },
        ...Object.values(WAYS).map((to) => ({ from: part.point, to })),
      ];
    } else {
      const { minX, maxX, minY, maxY } = drawing;
      const x = (minX + maxX) / 2;
      sides = [
        { from: { x, y: maxY }, to: WAYS.down! },
        { from: { x, y: minY }, to: WAYS.up! },
      ];
    }
    settle(moveClear(placeBeside(element, sides, settled), settled));
  }

  const shapes = base.flatMap((shape): EditedShape[] => {
    const index = "keep" in shape ? shape.keep : shape.instead;
    if (index === undefined) return [shape];
    const instead = replaced.get(index);
    if (instead) return [{ element: instead, instead: index }];
    return removed.has(index) ? [] : [shape];
  });
  const kept = shapes.map((shape) =>
    "keep" in shape ? elements[shape.keep]! : shape.element,
  );
  return [
    ...shapes,
    ...[...inkAdditions(added, kept), ...inkAdditions(outside, [])].map(
      (element) => ({ element }),
    ),
  ];
}
