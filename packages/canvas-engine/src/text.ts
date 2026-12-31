import type { CanvasElement } from "./elements.js";

export type TextElement = Extract<CanvasElement, { type: "text" }>;
export const TEXT_LINE_HEIGHT = 1.2;
/** The handwriting that pages load. Imported text can have its own font. */
export const DEFAULT_FONT_FAMILY = '"Patrick Hand", sans-serif';

/** Older text elements encode their size in strokeWidth. */
export function fontSizeOf(element: TextElement) {
  return element.fontSize ?? (element.strokeWidth ?? 3) * 10;
}

/** Imported text that asks for no font in particular gets ours. */
export const fontFamilyOf = ({ fontFamily }: TextElement) =>
  !fontFamily || fontFamily === "sans-serif" ? DEFAULT_FONT_FAMILY : fontFamily;

export function fontOf(element: TextElement) {
  return `${element.fontWeight ?? "normal"} ${fontSizeOf(element)}px ${fontFamilyOf(element)}`;
}

let context: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

/** For when a font has loaded: earlier widths were those of its fallback. */
export function forgetTextWidths() {
  widths.clear();
}

/** Whether something is written in the font of the canvas. */
export const usesDefaultFont = (elements: readonly CanvasElement[]) =>
  elements.some(
    (element) =>
      element.type === "text" && fontFamilyOf(element) === DEFAULT_FONT_FAMILY,
  );

function lineWidth(line: string, font: string, fontSize: number) {
  if (context === undefined)
    context =
      typeof document === "undefined"
        ? null
        : document.createElement("canvas").getContext("2d");
  // The API server also imports this package and has no canvas to measure with.
  if (!context) return line.length * fontSize * 0.5;
  const key = `${font}\n${line}`;
  const cached = widths.get(key);
  if (cached !== undefined) return cached;
  context.font = font;
  const width = context.measureText(line).width;
  if (widths.size > 4000) widths.clear();
  widths.set(key, width);
  return width;
}

export function measureText(element: TextElement) {
  const fontSize = fontSizeOf(element);
  const font = fontOf(element);
  const lines = element.content.split("\n");
  const lineHeight = fontSize * TEXT_LINE_HEIGHT;
  return {
    lines,
    fontSize,
    lineHeight,
    width: Math.max(1, ...lines.map((line) => lineWidth(line, font, fontSize))),
    height: lines.length * lineHeight,
  };
}
