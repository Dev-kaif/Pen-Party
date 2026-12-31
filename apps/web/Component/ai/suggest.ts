import { boundsOf, unionBounds, type CanvasElement } from "@repo/canvas-engine";

/** "3 × 240 + 90", "2x = 8" or "1/2", but not a name or a sentence. */
const MATH =
  /\d\s*[+\-−×*·÷/^]\s*[\d(a-z√]|[\da-z)²³]\s*=|[√∫∑π]|\b(sin|cos|tan|log|ln)\b/i;

/** Several strokes in a row, none of them long, are most likely written. */
function looksWritten(strokes: CanvasElement[]) {
  const all = unionBounds(strokes.map(boundsOf));
  if (!all || strokes.length < 3) return false;
  const width = all.maxX - all.minX;
  return (
    width > (all.maxY - all.minY) * 1.5 &&
    strokes.every((stroke) => {
      const { minX, maxX } = boundsOf(stroke);
      return maxX - minX < width / 2;
    })
  );
}

/**
 * What someone most likely wants with a selection. Only a first guess, made
 * without asking the AI: the other one is a click away.
 */
export function suggestCommand(
  selected: readonly CanvasElement[],
): "improve" | "solve" {
  const some = (...types: string[]) =>
    selected.filter(({ type }) => types.includes(type));
  // A photo cannot be improved, but the problem on it can be solved.
  if (some("image").length === selected.length) return "solve";
  // Lines are for fractions, and for the sum under a column.
  if (some("text", "freehand", "line").length < selected.length)
    return "improve";
  const written = selected.some(
    (element) => element.type === "text" && MATH.test(element.content),
  );
  return written || looksWritten(some("freehand")) ? "solve" : "improve";
}
