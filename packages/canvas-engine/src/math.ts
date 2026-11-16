import {
  sampleMath,
  type MathDefinition,
  type MathSegment,
} from "@repo/math-engine";
import type { CanvasElement, PathCommand } from "./elements.js";

const cache = new WeakMap<object, MathSegment>();
export function mathematicalSegments(
  element: Extract<CanvasElement, { type: "mathematical" }>,
  time = 0,
): MathSegment {
  const dynamic = element.definition.animation?.dynamicGeometry === true;
  const cached = !dynamic ? cache.get(element) : undefined;
  if (cached) return cached;
  let segments: MathSegment;
  try {
    segments = sampleMath(element.definition as MathDefinition, time).map(
      (path) =>
        path.map((point) => ({
          x: element.x + point.x * (element.definition.settings.scale ?? 30),
          y: element.y - point.y * (element.definition.settings.scale ?? 30),
        })),
    );
  } catch {
    return [];
  }
  if (!dynamic) cache.set(element, segments);
  return segments;
}

export function mathematicalPathCommands(
  element: Extract<CanvasElement, { type: "mathematical" }>,
): PathCommand[] {
  return mathematicalSegments(element).flatMap((segment) =>
    segment.flatMap((point, index) => [
      {
        command: index === 0 ? ("M" as const) : ("L" as const),
        x: point.x,
        y: point.y,
      },
    ]),
  );
}

export function mathematicalAsPath(
  element: Extract<CanvasElement, { type: "mathematical" }>,
): Extract<CanvasElement, { type: "vectorPath" }> {
  return {
    id: element.id,
    type: "vectorPath",
    x: 0,
    y: 0,
    commands: mathematicalPathCommands(element),
    rotation: element.rotation,
    strokeColor: element.strokeColor,
    strokeWidth: element.strokeWidth,
    opacity: element.opacity,
    fillColor: element.fillColor,
    order: element.order,
    groupId: element.groupId,
    lineCap: element.lineCap,
    lineJoin: element.lineJoin,
  };
}

/** Converts a persistent math definition into its current editable path geometry. */
export function convertMathElement(
  element: Extract<CanvasElement, { type: "mathematical" }>,
): Extract<CanvasElement, { type: "vectorPath" }> {
  return mathematicalAsPath(element);
}
