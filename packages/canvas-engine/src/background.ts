import type { CanvasElement } from "./elements.js";
import { boundsOf, centerOf } from "./geometry.js";

/** Whether dark marks show up better than light ones on a #rrggbb color. */
export function isLight(color: string) {
  const [r, g, b] = [1, 3, 5].map((at) =>
    parseInt(color.slice(at, at + 2), 16),
  );
  return r! * 0.299 + g! * 0.587 + b! * 0.114 > 140;
}

/** Marks lines that go with the background, also inside a grouped drawing. */
const LINE_ART_INK = "#fefefe";

/** Default colors, made for dark backgrounds, and how they look on light ones. */
const ON_LIGHT: Record<string, string> = {
  "#fff": "#1e1e24",
  "#ffffff": "#1e1e24",
  [LINE_ART_INK]: "#1e1e24",
  // Labels on the lines of diagrams.
  "#d4d4d8": "#3f3f46",
};
/** Titles of diagrams. The same color inside a box has to stay light. */
const TITLE = "#f4f4f5";
const WHITE_WITHOUT_COLOR = new Set(["line", "arrow", "freehand"]);
const adapted = new WeakMap<CanvasElement, CanvasElement>();

/**
 * How an element looks on a light background. Only the default color changes;
 * what is saved stays the same, so everyone can have their own background.
 */
export function onLightBackground<T extends CanvasElement>(element: T): T {
  const known = adapted.get(element);
  if (known) return known as T;
  let result = element;
  // White in illustrations is part of the picture.
  if (
    element.type !== "vectorPath" ||
    !element.groupId ||
    element.strokeColor === LINE_ART_INK
  ) {
    const stroke =
      element.strokeColor ??
      (WHITE_WITHOUT_COLOR.has(element.type) ? "#fff" : "");
    const isTitle =
      element.type === "text" && !element.groupId && stroke === TITLE;
    const strokeColor = ON_LIGHT[isTitle ? "#fff" : stroke.toLowerCase()];
    if (strokeColor) result = { ...result, strokeColor };
    // Text in an illustration or inside a box belongs with what is behind it.
    const fillColor =
      element.type === "text" &&
      (!element.groupId || element.fillColor === LINE_ART_INK) &&
      ON_LIGHT[element.fillColor?.toLowerCase() ?? ""];
    if (fillColor) result = { ...result, fillColor };
  }
  adapted.set(element, result);
  return result;
}

/** Black, white and the grays close to them, as #rgb or #rrggbb. */
function isPlainInk(color: string | undefined) {
  if (!color) return false;
  const hex = /^#[0-9a-f]{3}$/i.test(color)
    ? color.replace(/[0-9a-f]/gi, "$&$&")
    : color;
  if (/^(black|white)$/i.test(hex)) return true;
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
  const parts = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const low = Math.min(...parts);
  const high = Math.max(...parts);
  return high - low < 32 && (high < 90 || low > 200);
}

/**
 * A drawing of only lines has nothing behind it but the canvas, so its black
 * or white has to go with the canvas. Drawings with filled shapes are kept.
 */
export function inkLineArt(elements: CanvasElement[]): CanvasElement[] {
  const filled = elements.some(
    ({ type, fillColor }) =>
      type === "image" ||
      (type !== "text" &&
        !!fillColor &&
        !/^(none|transparent)$/i.test(fillColor)),
  );
  return filled ? elements : elements.map(inInk);
}

function inInk(element: CanvasElement): CanvasElement {
  const stroke = isPlainInk(element.strokeColor);
  const fill = element.type === "text" && isPlainInk(element.fillColor);
  return stroke || fill
    ? {
        ...element,
        ...(stroke && { strokeColor: LINE_ART_INK }),
        ...(fill && { fillColor: LINE_ART_INK }),
      }
    : element;
}

/** The same for what is added to a drawing, unless it is on a filled shape. */
export function inkAdditions(
  added: CanvasElement[],
  drawing: readonly CanvasElement[],
): CanvasElement[] {
  const filled = [...drawing, ...added].filter(
    ({ type, fillColor }) =>
      type === "image" ||
      (type !== "text" &&
        !!fillColor &&
        !/^(none|transparent)$/i.test(fillColor)),
  );
  return added.map((element) => {
    const { x, y } = centerOf(boundsOf(element));
    const covered = filled.some((shape) => {
      if (shape === element) return false;
      const { minX, minY, maxX, maxY } = boundsOf(shape);
      return x >= minX && x <= maxX && y >= minY && y <= maxY;
    });
    return covered ? element : inInk(element);
  });
}
