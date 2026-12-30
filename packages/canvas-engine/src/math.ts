import {
  sampleMath,
  type MathDefinition,
  type MathSegment,
} from "@repo/math-engine";
import type { CanvasElement, PathCommand } from "./elements.js";

const cache = new WeakMap<object, MathSegment>();
// Moving a plot creates a new element with the same definition, so the samples
// are kept per definition and only shifted per element.
const samples = new WeakMap<object, MathSegment>();
export function mathematicalSegments(
  element: Extract<CanvasElement, { type: "mathematical" }>,
  time = 0,
): MathSegment {
  const dynamic = element.definition.animation?.dynamicGeometry === true;
  const cached = !dynamic ? cache.get(element) : undefined;
  if (cached) return cached;
  let segments: MathSegment;
  try {
    let sampled = dynamic ? undefined : samples.get(element.definition);
    if (!sampled) {
      sampled = sampleMath(element.definition as MathDefinition, time);
      if (!dynamic) samples.set(element.definition, sampled);
    }
    const scale = element.definition.settings.scale ?? 30;
    segments = sampled.map((path) =>
      path.map((point) => ({
        x: element.x + point.x * scale,
        y: element.y - point.y * scale,
      })),
    );
  } catch {
    return [];
  }
  if (!dynamic) cache.set(element, segments);
  return segments;
}

type PlotFrame = { halfWidth: number; halfHeight: number; step: number };
const frames = new WeakMap<object, PlotFrame>();

/** How far the axes and grid of a plot reach from its origin, in its units. */
export function plotFrame(
  element: Extract<CanvasElement, { type: "mathematical" }>,
): PlotFrame {
  const known = frames.get(element.definition);
  if (known) return known;
  const { domain, settings } = element.definition;
  const least = Math.min(100, Math.max(5, (domain[1] - domain[0]) / 2));
  const scale = settings.scale ?? 30;
  let x = 0;
  let y = 0;
  for (const point of mathematicalSegments(element).flat()) {
    x = Math.max(x, Math.abs(point.x - element.x) / scale);
    y = Math.max(y, Math.abs(point.y - element.y) / scale);
  }
  // Around the whole curve, unless it shoots up like a tangent does.
  const reach = (size: number) => Math.max(least, Math.min(size, least * 4));
  const width = reach(x);
  const height = reach(y);
  const step =
    [1, 2, 5, 10, 20].find((size) => Math.max(width, height) / size <= 12) ??
    50;
  const whole = (size: number) => Math.ceil(size / step - 1e-6) * step;
  const frame = { halfWidth: whole(width), halfHeight: whole(height), step };
  frames.set(element.definition, frame);
  return frame;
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
