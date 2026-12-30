import type { CanvasElement } from "./elements.js";

/** Whether dark marks show up better than light ones on a #rrggbb color. */
export function isLight(color: string) {
  const [r, g, b] = [1, 3, 5].map((at) =>
    parseInt(color.slice(at, at + 2), 16),
  );
  return r! * 0.299 + g! * 0.587 + b! * 0.114 > 140;
}

/** Default colors, made for dark backgrounds, and how they look on light ones. */
const ON_LIGHT: Record<string, string> = {
  "#fff": "#1e1e24",
  "#ffffff": "#1e1e24",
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
  if (element.type !== "vectorPath" || !element.groupId) {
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
      !element.groupId &&
      ON_LIGHT[element.fillColor?.toLowerCase() ?? ""];
    if (fillColor) result = { ...result, fillColor };
  }
  adapted.set(element, result);
  return result;
}
