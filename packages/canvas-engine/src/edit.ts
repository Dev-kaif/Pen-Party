import { inkAdditions } from "./background.js";
import type { CanvasElement, Point } from "./elements.js";
import {
  boundsOf,
  centerOf,
  hitTest,
  intersects,
  unionBounds,
  type Bounds,
} from "./geometry.js";
import { resizeElement, translateElement } from "./manipulation.js";
import { compileSvg, elementToSvg } from "./svg.js";

/*
 * How the AI changes a drawing. It reads the drawing as an SVG in which every
 * shape has an id, and answers with an SVG of only what is different. All other
 * shapes stay exactly what and where they are.
 */

const MAX_EDIT_SHAPES = 300;
/** Of the drawing as the AI reads it. */
const MAX_EDIT_LENGTH = 60_000;
/** The longest side of the area the AI works in. */
const FRAME_SIZE = 1000;

/** One part of a changed drawing, from the back to the front. */
export type EditedShape =
  /** A shape as it was, by its place in the original list. */
  | { keep: number }
  /** A shape that is new, or that takes the place of an original. */
  | { element: CanvasElement; instead?: number };

const isFixed = ({ type }: CanvasElement) =>
  type === "image" || type === "mathematical" || type === "eraser";
const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** The area the AI works in: the drawing, with room for labels around it. */
export function frameOf(elements: readonly CanvasElement[]) {
  const drawing = unionBounds(elements.map(boundsOf));
  if (!drawing || !Object.values(drawing).every(Number.isFinite))
    throw new Error("The drawing has no valid size");
  const side = Math.max(
    1,
    drawing.maxX - drawing.minX,
    drawing.maxY - drawing.minY,
  );
  const sizes = elements
    .flatMap((element) =>
      element.type === "text" ? [element.fontSize ?? 24] : [],
    )
    .sort((a, b) => a - b);
  const text = sizes[sizes.length >> 1] ?? clamp(side / 22, 14, 48);
  const margin = Math.max(side / 4, text * 9);
  const canvas: Bounds = {
    minX: drawing.minX - margin,
    minY: drawing.minY - margin,
    maxX: drawing.maxX + margin,
    maxY: drawing.maxY + margin,
  };
  const scale = FRAME_SIZE / (side + margin * 2);
  const frame: Bounds = {
    minX: 0,
    minY: 0,
    maxX: (canvas.maxX - canvas.minX) * scale,
    maxY: (canvas.maxY - canvas.minY) * scale,
  };
  return { drawing, canvas, frame, scale, margin, text };
}

function moveBetween(
  element: CanvasElement,
  from: Bounds,
  to: Bounds,
  ratio: number,
): CanvasElement {
  const moved = resizeElement(element, from, to);
  return moved.strokeWidth
    ? { ...moved, strokeWidth: moved.strokeWidth * ratio }
    : moved;
}

/** Whole numbers are exact enough here, and much shorter. */
const shorten = (svg: string) =>
  svg.replace(/<[^>]+>/g, (tag) =>
    tag
      .replace(/-?\d+\.\d+(?:e-?\d+)?|-?\d+e-\d+/g, (number) => {
        const value = Number(number);
        return String(
          Math.abs(value) >= 10 ? Math.round(value) : Number(value.toFixed(2)),
        );
      })
      .replace(
        / (?:(?:fill|stroke)-opacity="1"|fill-rule="nonzero"|stroke-line(?:cap|join)="round"|font-weight="normal"|font-family="[^"]*"|stroke="none" stroke-width="[^"]*")/g,
        "",
      )
      .replace(/\s+(\/?>)$/, "$1"),
  );

function describe(element: CanvasElement, index: number) {
  const { minX, minY, maxX, maxY } = boundsOf(element);
  const box = `x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}"`;
  if (element.type === "image") return `<image ${box}/>`;
  if (element.type === "mathematical") return `<plot ${box}/>`;
  if (element.type === "eraser") return "";
  const id = `id="s${index + 1}"`;
  if (element.type === "freehand") {
    // The middle of the stroke, without the points that hardly matter.
    const points: typeof element.points = [];
    for (const point of element.points) {
      const last = points.at(-1);
      if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= 5)
        points.push(point);
    }
    const d = points.map(({ x, y }) => `${x} ${y}`).join("L");
    return `<path ${id} d="M${d}${points.length === 1 ? "h0.1" : ""}" fill="none" stroke="${element.strokeColor ?? "#ffffff"}" stroke-width="${element.strokeWidth ?? 1}"/>`;
  }
  const svg = elementToSvg(element);
  return (svg.match(/<(?:path|text)\b/g)?.length ?? 0) > 1
    ? `<g ${id}>${svg}</g>`
    : svg.replace(/^<(\w+)/, `<$1 ${id}`);
}

/** The points that give a stroke its shape, without its wobbles. */
export function straighten(points: Point[], tolerance: number): Point[] {
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last || points.length < 3) return points;
  const length = Math.hypot(last.x - first.x, last.y - first.y);
  let [far, distance] = [0, tolerance];
  points.forEach((point, index) => {
    const away = length
      ? Math.abs(
          (last.x - first.x) * (first.y - point.y) -
            (first.x - point.x) * (last.y - first.y),
        ) / length
      : Math.hypot(point.x - first.x, point.y - first.y);
    if (away > distance) [far, distance] = [index, away];
  });
  if (!far) return [first, last];
  return [
    ...straighten(points.slice(0, far + 1), tolerance).slice(0, -1),
    ...straighten(points.slice(far), tolerance),
  ];
}

/** Roughly where everything in a sketch is, for drawing it again. */
export function outlineSketch(elements: readonly CanvasElement[]) {
  const { canvas, frame, scale } = frameOf(elements);
  const round = ({ x, y }: Point) => `${Math.round(x)},${Math.round(y)}`;
  // Ends that nearly meet are one corner, or it would get a side in between.
  const corners: Point[] = [];
  const join = (point: Point) => {
    const near = corners.find(
      ({ x, y }) => Math.hypot(x - point.x, y - point.y) < 30,
    );
    if (!near) corners.push(point);
    return near ?? point;
  };
  const joinEnds = (points: Point[]) =>
    points.map((point, at) =>
      at === 0 || at === points.length - 1 ? join(point) : point,
    );
  return elements
    .map((original) => {
      const element = moveBetween(original, canvas, frame, scale);
      const { minX, minY, maxX, maxY } = boundsOf(element);
      if (element.type === "text")
        return `text ${JSON.stringify(element.content)} at ${round({ x: minX, y: maxY })}`;
      if (element.type === "freehand")
        return `stroke ${joinEnds(straighten(element.points, 22)).map(round).join(" ")}`;
      if (element.type === "line" || element.type === "arrow")
        return `${element.type} ${round({ x: element.x1, y: element.y1 })} ${round({ x: element.x2, y: element.y2 })}`;
      return `${element.type} from ${round({ x: minX, y: minY })} to ${round({ x: maxX, y: maxY })}`;
    })
    .join("\n");
}

/** The drawing as the AI reads it. */
export function describeForEdit(elements: readonly CanvasElement[]) {
  const { drawing, canvas, frame, scale, margin, text } = frameOf(elements);
  const width = Math.round(frame.maxX);
  const height = Math.round(frame.maxY);
  const shapes = elements
    .map((element, index) =>
      describe(moveBetween(element, canvas, frame, scale), index),
    )
    .filter(Boolean)
    .join("\n");
  const start = Math.round(margin * scale);
  return {
    svg: shorten(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">\n${shapes}\n</svg>`,
    ),
    width,
    height,
    /** Where the drawing is, inside its margins. */
    area: {
      left: start,
      top: start,
      right: Math.round(start + (drawing.maxX - drawing.minX) * scale),
      bottom: Math.round(start + (drawing.maxY - drawing.minY) * scale),
    },
    /** A size for labels that reads well on the canvas. */
    fontSize: Math.round(text * scale),
  };
}

/** Why the AI cannot change these, or null when it can. */
export function editProblem(elements: readonly CanvasElement[]) {
  if (elements.length > MAX_EDIT_SHAPES)
    return `That is ${elements.length} shapes. Select up to ${MAX_EDIT_SHAPES}, such as only the part to change.`;
  return describeForEdit(elements).svg.length > MAX_EDIT_LENGTH
    ? "That drawing is too detailed to send at once. Select only the part to change."
    : null;
}

/**
 * Puts things on a line: `data-on="x1 y1 x2 y2 0.3"` on a group that is drawn
 * upright around 0,0, with its ground at y = 0. Models are bad at such angles.
 */
const standOnLines = (svg: string) =>
  svg.replace(
    /<g\b([^>]*?)\sdata-on\s*=\s*["']([^"']*)["']([^>]*)>/gi,
    (tag, before: string, value: string, after: string) => {
      const [x1, y1, x2, y2, at = 0.5] = value
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (![x1, y1, x2, y2, at].every(Number.isFinite)) return tag;
      // Always with its top up, whichever way the line was written.
      const [dx, dy] = [x2! - x1!, y2! - y1!];
      const angle = (Math.atan(dx ? dy / dx : 0) * 180) / Math.PI;
      const rest = `${before} ${after}`.replace(
        /\stransform\s*=\s*("[^"]*"|'[^']*')/gi,
        "",
      );
      return `<g${rest} transform="translate(${x1! + dx * at} ${y1! + dy * at}) rotate(${angle})">`;
    },
  );

/** A line that was marked as an arrow, as the arrow people can edit here. */
function toArrow(element: CanvasElement): CanvasElement {
  if (element.type !== "vectorPath" || element.commands.length !== 2)
    return element;
  const [start, end] = element.commands;
  if (start?.command !== "M" || end?.command !== "L") return element;
  const { id, x, y, strokeColor, strokeWidth, strokeStyle, opacity } = element;
  return {
    id,
    type: "arrow",
    x1: x + start.x,
    y1: y + start.y,
    x2: x + end.x,
    y2: y + end.y,
    strokeColor: strokeColor ?? "#ffffff",
    strokeWidth,
    strokeStyle,
    opacity,
  };
}

/** How much of a text at this place would cover something, from 0. */
export function covers(box: Bounds, others: readonly CanvasElement[]) {
  const reach = Math.min(box.maxY - box.minY, box.maxX - box.minX) / 4;
  let count = 0;
  for (const element of others) {
    if (element.type === "text") {
      if (intersects(box, boundsOf(element))) count += 20;
      continue;
    }
    for (let across = 0; across <= 8; across++)
      for (let down = 0; down <= 2; down++)
        if (
          hitTest(
            element,
            box.minX + ((box.maxX - box.minX) * across) / 8,
            box.minY + ((box.maxY - box.minY) * down) / 2,
            reach,
          )
        )
          count++;
  }
  return count;
}

/** The part of a text box that is really filled with letters. */
export const lettersOf = (element: CanvasElement): Bounds => {
  const { minX, minY, maxX, maxY } = boundsOf(element);
  const inset = (maxY - minY) * 0.2;
  return {
    minX: Math.min(minX + inset / 2, (minX + maxX) / 2),
    minY: minY + inset,
    maxX: Math.max(maxX - inset / 2, (minX + maxX) / 2),
    maxY: maxY - inset,
  };
};

/** Whether letters lie across something, instead of beside or inside it. */
export function isCrossed(box: Bounds, others: readonly CanvasElement[]) {
  return others.some((element) => {
    if (element.type === "text") return intersects(box, lettersOf(element));
    const hits: boolean[] = [];
    for (let across = 0; across <= 12; across++)
      for (let down = 0; down <= 3; down++)
        hits.push(
          hitTest(
            element,
            box.minX + ((box.maxX - box.minX) * across) / 12,
            box.minY + ((box.maxY - box.minY) * down) / 3,
            (box.maxY - box.minY) / 6,
          ),
        );
    // On top of a filled shape is fine, and so is a line that ends at the text.
    return hits.slice(8, -8).includes(true) && hits.includes(false);
  });
}

/** Moves a new text that lies across something to the nearest free place. */
export function moveClear(
  element: CanvasElement,
  others: readonly CanvasElement[],
) {
  if (element.type !== "text" || !isCrossed(lettersOf(element), others))
    return element;
  const { minY, maxY } = boundsOf(element);
  for (let ring = 1; ring <= 10; ring++)
    for (const angle of [270, 90, 0, 180, 315, 225, 45, 135]) {
      const reach = ((maxY - minY) * ring) / 2;
      const moved = translateElement(
        element,
        Math.cos((angle * Math.PI) / 180) * reach,
        Math.sin((angle * Math.PI) / 180) * reach,
      );
      if (!isCrossed(lettersOf(moved), others)) return moved;
    }
  return element;
}

/** A place at the edge of something, and the way that leads away from it. */
export type Side = { from: Point; to: Point };

export function sidesOf(bounds: Bounds, arrow?: CanvasElement): Side[] {
  if (arrow?.type === "arrow") {
    // Straight away from its middle, first to the side that is up.
    const [dx, dy] = [arrow.x2 - arrow.x1, arrow.y2 - arrow.y1];
    const length = (Math.hypot(dx, dy) || 1) * (dx < 0 ? -1 : 1);
    const from = {
      x: (arrow.x1 + arrow.x2) / 2,
      y: (arrow.y1 + arrow.y2) / 2,
    };
    return [
      { from, to: { x: dy / length, y: -dx / length } },
      { from, to: { x: -dy / length, y: dx / length } },
    ];
  }
  const middle = centerOf(bounds);
  return [
    { from: { x: middle.x, y: bounds.minY }, to: { x: 0, y: -1 } },
    { from: { x: bounds.maxX, y: middle.y }, to: { x: 1, y: 0 } },
    { from: { x: bounds.minX, y: middle.y }, to: { x: -1, y: 0 } },
    { from: { x: middle.x, y: bounds.maxY }, to: { x: 0, y: 1 } },
  ];
}

/** Moves a text to the first of these sides that is free, or the freest. */
export function placeBeside(
  element: CanvasElement,
  sides: readonly Side[],
  others: readonly CanvasElement[],
  gaps = [0.4, 1, 1.7, 2.6],
) {
  const box = boundsOf(element);
  const [width, height] = [box.maxX - box.minX, box.maxY - box.minY];
  const line = element.fontSize ?? height;
  const center = centerOf(box);
  let best = { element, cost: Infinity };
  for (const gap of gaps)
    for (const { from, to } of sides) {
      const away =
        (Math.abs(to.x) * width + Math.abs(to.y) * height) / 2 + line * gap;
      const moved = translateElement(
        element,
        from.x + to.x * away - center.x,
        from.y + to.y * away - center.y,
      );
      const cost = covers(boundsOf(moved), others);
      if (cost < best.cost) best = { element: moved, cost };
    }
  return best.element;
}

/** Moves texts with an id like "label-roof" to a free place beside "roof". */
function placeLabels(
  elements: readonly CanvasElement[],
  ids: readonly (string | undefined)[],
): CanvasElement[] {
  const targets = elements.map(({ type }, at) =>
    type === "text"
      ? /^label-(.+?)(?:-\d+)?$/.exec(ids[at] ?? "")?.[1]
      : undefined,
  );
  const partsOf = (target: string) =>
    elements.filter(
      ({ type }, index) => type !== "text" && ids[index] === target,
    );
  const others = elements.filter(
    (_, at) => !targets[at] || !partsOf(targets[at]).length,
  );
  return elements.map((element, at) => {
    const parts = targets[at] ? partsOf(targets[at]) : [];
    const bounds = unionBounds(parts.map(boundsOf));
    if (!bounds) return element;
    const box = boundsOf(element);
    const own = centerOf(box);
    const isInside =
      own.x > bounds.minX &&
      own.x < bounds.maxX &&
      own.y > bounds.minY &&
      own.y < bounds.maxY;
    // A name inside of its box belongs there.
    if (
      isInside &&
      !isCrossed(
        lettersOf(element),
        elements.filter(({ type }) => type !== "text"),
      )
    ) {
      others.push(element);
      return element;
    }
    const [arrow] = parts;
    const placed = placeBeside(
      element,
      sidesOf(bounds, parts.length === 1 ? arrow : undefined),
      others,
    );
    others.push(placed);
    return placed;
  });
}

/** Reads the answer of the AI. Throws when it cannot be used. */
export function readEdit(
  text: string,
  elements: readonly CanvasElement[],
  /** The answer is the whole drawing, instead of only what is different. */
  { whole = false }: { whole?: boolean } = {},
): { shapes: EditedShape[]; warnings: string[] } {
  const { drawing, canvas, frame, scale } = frameOf(elements);
  // Some models write about it first, or put a code fence around it.
  const answer = standOnLines(
    text.match(/<svg\b[\s\S]*?<\/svg>/gi)?.at(-1) ?? "",
  );
  const opening = /<svg\b[^>]*>/i.exec(answer)?.[0];
  if (!opening) throw new Error("The answer has no <svg>");
  const original = (id: string | undefined) => {
    if (whole) return undefined;
    const index = /^s\d+$/.test(id ?? "") ? Number(id!.slice(1)) - 1 : -1;
    const element = elements[index];
    return element && !isFixed(element) ? index : undefined;
  };
  const listed = /\bdata-remove\s*=\s*["']([^"']*)["']/i.exec(opening)?.[1];
  const removed = new Set(
    whole || listed?.trim() === "all"
      ? elements.flatMap((element, index) => (isFixed(element) ? [] : [index]))
      : (listed ?? "").split(/[\s,]+/).map(original),
  );
  removed.delete(undefined);

  const owners: (string | undefined)[] = [];
  let made: CanvasElement[] = [];
  let warnings: string[] = [];
  if (
    /<(?:path|rect|circle|ellipse|line|polygon|polyline|text)\b/i.test(answer)
  )
    ({ elements: made, warnings } = compileSvg(
      // Always in the area it was given, whatever it wrote there.
      answer.replace(
        opening,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${frame.maxX} ${frame.maxY}">`,
      ),
      (id) => `edit-${owners.push(id)}`,
    ));
  if (!made.length && (whole || !removed.size))
    throw new Error("The answer changes nothing");

  const replacements = new Map<number, CanvasElement[]>();
  const added: CanvasElement[] = [];
  const placed = placeLabels(
    made.map((element, at) =>
      /^arrow/i.test(owners[at] ?? "") ? toArrow(element) : element,
    ),
    owners,
  );
  const changed = new Set([...removed, ...owners.map(original)]);
  const staying = elements
    .filter((_, index) => !changed.has(index))
    .map((element) => moveBetween(element, canvas, frame, scale));
  placed.forEach((element, at) => {
    const owner = original(owners[at]);
    const clear =
      owner === undefined
        ? moveClear(element, [
            ...staying,
            ...placed.filter((_, index) => index !== at),
          ])
        : element;
    placed[at] = clear;
    const moved = moveBetween(clear, frame, canvas, 1 / scale);
    if (owner === undefined) added.push(moved);
    else replacements.set(owner, [...(replacements.get(owner) ?? []), moved]);
  });
  const kept = elements.flatMap((element, index) => {
    const instead = replacements.get(index);
    return instead ?? (removed.has(index) ? [] : [element]);
  });
  // A background would hide the drawing from in front of it.
  const isBackground = (element: CanvasElement) => {
    const { minX, minY, maxX, maxY } = boundsOf(element);
    return (
      element.type !== "text" &&
      !!element.fillColor &&
      minX <= drawing.minX &&
      minY <= drawing.minY &&
      maxX >= drawing.maxX &&
      maxY >= drawing.maxY
    );
  };
  const inked = inkAdditions(added, kept);
  const behind = kept.length ? inked.filter(isBackground) : [];
  const shapes: EditedShape[] = [
    ...behind.map((element) => ({ element })),
    ...elements.flatMap((_, index): EditedShape[] => {
      const instead = replacements.get(index);
      if (instead)
        return instead.map((element) => ({ element, instead: index }));
      return removed.has(index) ? [] : [{ keep: index }];
    }),
    ...inked
      .filter((element) => !behind.includes(element))
      .map((element) => ({ element })),
  ];
  if (!shapes.length) throw new Error("The answer leaves nothing over");
  return { shapes, warnings };
}

/**
 * The changed drawing. It follows what happened to the original since it was
 * sent, such as being moved to another place.
 */
export function applyEdit(
  shapes: readonly EditedShape[],
  sent: readonly CanvasElement[],
  current: readonly CanvasElement[],
): CanvasElement[] {
  const now = new Map(current.map((element) => [element.id, element]));
  const left = sent.filter(({ id }) => now.has(id));
  const from = unionBounds(left.map(boundsOf));
  const to = unionBounds(left.map(({ id }) => boundsOf(now.get(id)!)));
  const follow = (element: CanvasElement) =>
    from && to ? resizeElement(element, from, to) : element;
  const groups = new Set(sent.map(({ groupId }) => groupId));
  const group = groups.size === 1 ? [...groups][0] : undefined;
  return shapes.flatMap((shape): CanvasElement[] => {
    if ("keep" in shape) {
      const original = sent[shape.keep];
      if (!original || original.type === "image") return [];
      const element = left.length ? now.get(original.id) : original;
      return element ? [element] : [];
    }
    const { groupId: _, ...element } = follow(shape.element);
    const groupId =
      shape.instead === undefined ? group : sent[shape.instead]?.groupId;
    return [(groupId ? { ...element, groupId } : element) as CanvasElement];
  });
}
