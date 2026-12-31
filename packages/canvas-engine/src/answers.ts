import type { CanvasElement } from "./elements.js";
import {
  boundsOf,
  geometryBoundsOf,
  unionBounds,
  type Bounds,
} from "./geometry.js";
import { measureText, type TextElement } from "./text.js";

/** Part of a picture, from 0 to 1. */
type Box = { left: number; top: number; right: number; bottom: number };

/** What a picture showed when it was taken. */
export type PictureContent = {
  area: Bounds;
  parts: Array<{ id: string; bounds: Bounds }>;
};
export type Answer = {
  /** The problem as it was read, to find it on the canvas. */
  problem: string;
  /** What to write, such as "= 810". */
  label: string;
  /** Goes in front when there are several problems, such as "(1)". */
  number: string;
  box: Box | null;
};
type Lookup = {
  get(id: string): CanvasElement | undefined;
  all(): readonly CanvasElement[];
  query(area: Bounds): CanvasElement[];
};

/** Where a problem is, and how it is written. */
type Spot = {
  bounds: Bounds;
  baseline: number;
  fontSize: number;
  style: Pick<TextElement, "fontFamily" | "fontWeight">;
  /** The problem already ends with "=". */
  hasEquals: boolean;
};

const MARK = "#ffeb3b";
/** Lines of text touch each other, which is not an overlap. */
const TOUCH = 0.01;
const overlaps = (a: Bounds, b: Bounds) =>
  a.minX < b.maxX - TOUCH &&
  a.maxX > b.minX + TOUCH &&
  a.minY < b.maxY - TOUCH &&
  a.maxY > b.minY + TOUCH;
const contains = (outer: Bounds, inner: Bounds) =>
  outer.minX <= inner.minX &&
  outer.maxX >= inner.maxX &&
  outer.minY <= inner.minY &&
  outer.maxY >= inner.maxY;
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[×·✕]/g, "*")
    .replace(/[÷⁄]/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/=?\??$/, "");

/** The box around each line, as lines can be much shorter than the text. */
function lineBounds(element: TextElement): Bounds[] {
  const { lines, lineHeight, fontSize } = measureText(element);
  return lines.map((content, index) => {
    const { minX, maxX } = geometryBoundsOf({ ...element, content });
    const minY = element.y - fontSize + index * lineHeight;
    return { minX, maxX, minY, maxY: minY + lineHeight };
  });
}

function textSpot(element: TextElement, line: number): Spot {
  const { lines, lineHeight, fontSize } = measureText(element);
  const { fontFamily, fontWeight } = element;
  return {
    bounds: element.rotation ? boundsOf(element) : lineBounds(element)[line]!,
    baseline: element.y + line * lineHeight,
    fontSize,
    style: { fontFamily, fontWeight },
    hasEquals: /=\s*\??\s*$/.test(lines[line]!),
  };
}

/** Finds a problem that was typed on the canvas by its text. */
function findTyped(
  problem: string,
  elements: readonly CanvasElement[],
  used: Set<string>,
): Spot | null {
  const wanted = normalize(problem);
  if (!wanted) return null;
  const matches = (exact: boolean) => {
    for (const element of elements) {
      if (element.type !== "text") continue;
      const lines = element.content.split("\n");
      const fits = (text: string) =>
        exact
          ? normalize(text) === wanted
          : wanted.length > 2 && normalize(text).includes(wanted);
      let line = lines.findIndex(
        (text, index) => !used.has(`${element.id}:${index}`) && fits(text),
      );
      // A system of equations is one problem over several lines.
      if (line < 0 && lines.length > 1 && fits(element.content))
        line = lines.length - 1;
      if (line < 0 || used.has(`${element.id}:${line}`)) continue;
      used.add(`${element.id}:${line}`);
      return textSpot(element, line);
    }
    return null;
  };
  return matches(true) ?? matches(false);
}

/** Finds a drawn problem by where it was in the picture. */
function findDrawn(
  box: Box | null,
  alone: boolean,
  { area, parts }: PictureContent,
  elements: Lookup,
  used: Set<string>,
): Spot | null {
  const width = area.maxX - area.minX;
  const height = area.maxY - area.minY;
  const seen: Bounds | null = box && {
    minX: area.minX + box.left * width,
    maxX: area.minX + box.right * width,
    minY: area.minY + box.top * height,
    maxY: area.minY + box.bottom * height,
  };
  if (!seen && !alone) return null;
  const free = parts.filter(({ id }) => !used.has(id));
  const slack = seen ? (seen.maxY - seen.minY) * 0.2 : 0;
  let found = free.filter(({ bounds }) => {
    if (!seen) return true;
    const x = (bounds.minX + bounds.maxX) / 2;
    const y = (bounds.minY + bounds.maxY) / 2;
    return (
      x >= seen.minX - slack &&
      x <= seen.maxX + slack &&
      y >= seen.minY - slack &&
      y <= seen.maxY + slack
    );
  });
  // The box can be off. With one problem, what was drawn says enough.
  if (!found.length && alone) found = free;
  const current = found.flatMap(({ id }) => {
    const element = elements.get(id);
    return element && element.type !== "eraser" ? [element] : [];
  });
  const written = current.filter(({ type }) => type !== "image");
  if (!written.length) {
    // On a photo, only the box says where the problem is.
    const bounds = seen ?? unionBounds(current.map(boundsOf));
    if (!bounds) return null;
    const size = (bounds.maxY - bounds.minY) * 0.8;
    return {
      bounds,
      baseline: bounds.maxY - size * 0.15,
      fontSize: Math.min(72, Math.max(14, size)),
      style: {},
      hasEquals: false,
    };
  }
  for (const { id } of written) used.add(id);
  const typed = written.find((element) => element.type === "text");
  if (typed && written.length === 1) {
    const middle = seen && (seen.minY + seen.maxY) / 2;
    const lines = lineBounds(typed);
    const line = middle
      ? lines.findIndex(({ maxY }) => maxY >= middle)
      : lines.length - 1;
    return textSpot(typed, line < 0 ? lines.length - 1 : line);
  }
  const strokes = written.map(geometryBoundsOf);
  const bounds = unionBounds(strokes)!;
  // Dots and minus signs say nothing about the size of the writing.
  const heights = strokes
    .map(({ minY, maxY }) => maxY - minY)
    .sort((a, b) => a - b);
  const tall = heights[Math.floor((heights.length - 1) * 0.75)]!;
  const digit = Math.max(tall, heights.at(-1)! * 0.5);
  const lastLine = strokes
    .filter(
      ({ minY, maxY }) =>
        maxY - minY >= digit * 0.5 && maxY > bounds.maxY - digit * 0.6,
    )
    .map(({ maxY }) => maxY)
    .sort((a, b) => a - b);
  return {
    bounds,
    baseline: lastLine[Math.floor(lastLine.length / 2)] ?? bounds.maxY,
    // Digits are about 0.72 of the size of a font.
    fontSize: Math.min(160, Math.max(14, digit / 0.72)),
    style: {},
    hasEquals: false,
  };
}

/** Whether nothing would be covered. A frame around both does not count. */
function isFree(
  area: Bounds,
  elements: Lookup,
  placed: Bounds[],
  problem?: Bounds,
) {
  if (placed.some((other) => overlaps(other, area))) return false;
  return !elements.query(area).some((element) => {
    if (element.type === "text" && !element.rotation)
      return lineBounds(element).some((line) => overlaps(line, area));
    const bounds = boundsOf(element);
    if (!overlaps(bounds, area)) return false;
    const frame = !["text", "image", "freehand", "eraser"].includes(
      element.type,
    );
    return !(
      frame &&
      problem &&
      contains(bounds, area) &&
      contains(bounds, problem)
    );
  });
}

const moved = (area: Bounds, dx: number, dy: number): Bounds => ({
  minX: area.minX + dx,
  maxX: area.maxX + dx,
  minY: area.minY + dy,
  maxY: area.maxY + dy,
});

/** How far to move something so that it covers nothing. */
function findRoom(
  area: Bounds,
  elements: Lookup,
  placed: Bounds[],
  near: Bounds | null,
  gap: number,
) {
  if (near) {
    const dx = near.minX - area.minX;
    const below = near.maxY + gap - area.minY;
    const step = Math.max(4, (area.maxY - area.minY) / 2);
    for (let tries = 0; tries < 60; tries++) {
      const dy = below + tries * step;
      if (isFree(moved(area, dx, dy), elements, placed, near))
        return { dx, dy };
    }
  } else if (isFree(area, elements, placed)) return { dx: 0, dy: 0 };
  // Next to everything there is always room.
  const everything = unionBounds([...elements.all().map(boundsOf), ...placed])!;
  return {
    dx: everything.maxX + 48 - area.minX,
    dy: (near?.minY ?? area.minY) - area.minY,
  };
}

/**
 * Writes each answer right after its problem: on the same baseline and in the
 * same size, or below it when there is no room. Answers cover nothing.
 */
export function placeAnswers(
  answers: Answer[],
  picture: PictureContent | null,
  elements: Lookup,
  center: { x: number; y: number },
): CanvasElement[] {
  const used = new Set<string>();
  const placed: Bounds[] = [];
  const shown = picture
    ? picture.parts.flatMap(({ id }) => elements.get(id) ?? [])
    : elements.all();
  return answers.flatMap(({ problem, label, number, box }) => {
    const spot =
      findTyped(problem, shown, used) ??
      (picture &&
        findDrawn(box, answers.length === 1, picture, elements, used));
    const fontSize = spot?.fontSize ?? 32;
    const value = spot?.hasEquals ? label.replace(/^=\s*/, "") : label;
    const text = {
      id: crypto.randomUUID(),
      type: "text",
      x: 0,
      y: 0,
      content: number ? `${number} ${value}` : value,
      fontSize,
      ...(spot?.style.fontFamily && { fontFamily: spot.style.fontFamily }),
      ...(spot?.style.fontWeight && { fontWeight: spot.style.fontWeight }),
      strokeColor: "#111111",
    } as TextElement;
    const { width } = measureText(text);
    const padX = fontSize * 0.22;
    const at = (x: number, y: number): Bounds => ({
      minX: x - padX,
      maxX: x + width + padX,
      minY: y - fontSize,
      maxY: y + fontSize * 0.2,
    });
    let x = center.x - width / 2;
    let y = center.y;
    if (spot) {
      x = spot.bounds.maxX + fontSize * 0.35 + padX;
      y = spot.baseline;
    }
    if (!spot || !isFree(at(x, y), elements, placed, spot.bounds)) {
      const { dx, dy } = findRoom(
        at(x, y),
        elements,
        placed,
        spot?.bounds ?? null,
        fontSize * 0.25,
      );
      x += dx;
      y += dy;
    }
    const area = at(x, y);
    placed.push(area);
    const groupId = crypto.randomUUID();
    return [
      {
        id: crypto.randomUUID(),
        type: "rectangle",
        x: area.minX,
        y: area.minY,
        width: area.maxX - area.minX,
        height: area.maxY - area.minY,
        strokeColor: MARK,
        strokeWidth: 1,
        fillColor: MARK,
        groupId,
      },
      { ...text, x, y, groupId },
    ];
  });
}

/** A text where there is room: below something, or in the middle. */
export function placeText(
  content: string,
  fontSize: number,
  near: Bounds | null,
  elements: Lookup,
  center: { x: number; y: number },
): CanvasElement {
  const text = {
    id: crypto.randomUUID(),
    type: "text",
    x: center.x,
    y: center.y,
    content,
    fontSize,
    // White is shown dark on light backgrounds.
    strokeColor: "#ffffff",
  } as TextElement;
  const area = geometryBoundsOf(text);
  const { dx, dy } = findRoom(area, elements, [], near, fontSize * 0.6);
  return { ...text, x: text.x + dx, y: text.y + dy };
}
