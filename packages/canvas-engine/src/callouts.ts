import type { CanvasElement, Point } from "./elements.js";
import { boundsOf, centerOf, hitTest, unionBounds } from "./geometry.js";
import { translateElement } from "./manipulation.js";

/*
 * Labels for crowded drawings: in columns to the left and right of it, each
 * with an arrow to the part that it names.
 */

export type Callout = { text: CanvasElement; target: Point };

const REGIONS = /^(?:(top|bottom)[ -]?)?(left|right)?$/;

/** The part and area in references such as "s3+s4" or "s3 top left". */
export function readRegion(reference: string) {
  const [, parts = "", area = ""] =
    /^\s*(s\d+(?:\s*\+\s*s\d+)*)(?:\s+(.+?))?\s*$/.exec(reference) ?? [];
  const isInside = /^inside$/i.test(area);
  const match = REGIONS.exec(isInside ? "" : area.toLowerCase());
  if (!parts || !match) return null;
  return {
    parts,
    x: match[2] === "left" ? 0.2 : match[2] === "right" ? 0.8 : 0.5,
    y: match[1] === "top" ? 0.2 : match[1] === "bottom" ? 0.8 : 0.5,
    isWhole: !area,
    isInside,
  };
}

/**
 * Where to point at a part: on what can be seen of it, and not where
 * something else lies on top.
 */
export function visiblePoint(
  parts: readonly CanvasElement[],
  elements: readonly CanvasElement[],
  at = { x: 0.5, y: 0.5 },
): Point {
  const bounds = unionBounds(parts.map(boundsOf))!;
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const reach = Math.max(width, height) / 40;
  const seen: Point[] = [];
  const hidden: Point[] = [];
  for (let across = 1; across < 24; across++)
    for (let down = 1; down < 24; down++) {
      const point = {
        x: bounds.minX + (width * across) / 24,
        y: bounds.minY + (height * down) / 24,
      };
      const top = [...elements]
        .reverse()
        .find((element) =>
          hitTest(
            element,
            point.x,
            point.y,
            parts.includes(element) ? reach : 0,
          ),
        );
      (top && parts.includes(top) ? seen : hidden).push(point);
    }
  const wanted = seen.length
    ? {
        // The middle of what is seen, moved towards the wanted area.
        x:
          at.x === 0.5
            ? seen.reduce((sum, { x }) => sum + x, 0) / seen.length
            : bounds.minX + width * at.x,
        y:
          at.y === 0.5
            ? seen.reduce((sum, { y }) => sum + y, 0) / seen.length
            : bounds.minY + height * at.y,
      }
    : { x: bounds.minX + width * at.x, y: bounds.minY + height * at.y };
  // Well inside of what is seen, rather than at the edge to something else.
  const enough = Math.max(width, height) / 8;
  const score = ({ x, y }: Point) =>
    hidden.reduce(
      (least, other) => Math.min(least, Math.hypot(x - other.x, y - other.y)),
      enough,
    ) -
    Math.hypot(x - wanted.x, y - wanted.y) / 4;
  let best = { point: wanted, value: -Infinity };
  for (const point of seen) {
    const value = score(point);
    if (value > best.value) best = { point, value };
  }
  return best.point;
}

/** Whether a label is right at the lines of a part, not only at its box. */
export function isAt(text: CanvasElement, part: CanvasElement, reach: number) {
  const { minX, minY, maxX, maxY } = boundsOf(text);
  for (let across = 0; across <= 6; across++)
    for (let down = 0; down <= 2; down++)
      if (
        hitTest(
          part,
          minX + ((maxX - minX) * across) / 6,
          minY + ((maxY - minY) * down) / 2,
          reach,
        )
      )
        return true;
  return false;
}

const cross = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const isCrossing = (a: Point, b: Point, c: Point, d: Point) =>
  cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;

/** Places the labels, and returns each with its arrow. */
export function placeCallouts(
  callouts: readonly Callout[],
  drawing: readonly CanvasElement[],
  fontSize: number,
  nextId: () => string,
): CanvasElement[] {
  const bounds = unionBounds(drawing.map(boundsOf));
  if (!bounds || !callouts.length) return [];
  const middle = (bounds.minX + bounds.maxX) / 2;
  const byX = [...callouts].sort((a, b) => a.target.x - b.target.x);
  // Both sides get about as many, so that no column gets much too long.
  const half = Math.ceil(byX.length / 2);
  const natural = byX.filter(({ target }) => target.x < middle).length;
  const split = Math.min(Math.max(natural, half - 2), half + 2);
  const gap = fontSize * 0.6;
  const boxOf = ({ text }: Callout) => boundsOf(text);
  const heightOf = (callout: Callout) =>
    boxOf(callout).maxY - boxOf(callout).minY;

  return [byX.slice(0, split), byX.slice(split)].flatMap((column, side) => {
    if (!column.length) return [];
    column.sort((a, b) => a.target.y - b.target.y);
    const total =
      column.reduce((sum, callout) => sum + heightOf(callout) + gap, 0) - gap;
    // Each beside its part, and moved apart where they would touch.
    const tops: number[] = [];
    column.forEach((callout, index) => {
      const wanted = callout.target.y - heightOf(callout) / 2;
      const before = column[index - 1];
      tops.push(
        before
          ? Math.max(wanted, tops[index - 1]! + heightOf(before) + gap)
          : wanted,
      );
    });
    let limit = Math.max(bounds.maxY, bounds.minY + total);
    for (let index = column.length - 1; index >= 0; index--) {
      tops[index] = Math.min(tops[index]!, limit - heightOf(column[index]!));
      limit = tops[index]! - gap;
    }
    const top = Math.min(...tops);
    const bottom = tops.at(-1)! + heightOf(column.at(-1)!);
    // Only what is beside the labels has to be kept clear.
    const beside = unionBounds(
      drawing
        .map(boundsOf)
        .filter(({ minY, maxY }) => maxY > top && minY < bottom),
    );
    const edge = side
      ? Math.max(beside?.maxX ?? middle, middle) + fontSize * 1.5
      : Math.min(beside?.minX ?? middle, middle) - fontSize * 1.5;
    const slots = column.map((callout, index) => ({
      x: edge,
      y: tops[index]! + heightOf(callout) / 2,
    }));
    const order = [...column];
    for (let round = 0; round < order.length; round++)
      for (let a = 0; a < order.length; a++)
        for (let b = a + 1; b < order.length; b++)
          if (
            isCrossing(
              slots[a]!,
              order[a]!.target,
              slots[b]!,
              order[b]!.target,
            ) &&
            // Texts of other heights would no longer fit.
            Math.abs(heightOf(order[a]!) - heightOf(order[b]!)) < 1
          )
            [order[a], order[b]] = [order[b]!, order[a]!];
    return order.flatMap((callout, index): CanvasElement[] => {
      const slot = slots[index]!;
      const box = boxOf(callout);
      const center = centerOf(box);
      const half = (box.maxX - box.minX) / 2 + fontSize * 0.35;
      const { target } = callout;
      return [
        {
          id: nextId(),
          type: "arrow",
          x1: slot.x,
          y1: slot.y,
          x2: target.x,
          y2: target.y,
          strokeColor: "#ffffff",
          strokeWidth: fontSize / 12,
        },
        translateElement(
          callout.text,
          slot.x + (side ? half : -half) - center.x,
          slot.y - center.y,
        ),
      ];
    });
  });
}
