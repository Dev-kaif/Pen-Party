import type { MathSegment } from "@repo/math-engine";
import type { CanvasElement } from "./elements.js";
import { mathematicalSegments } from "./math.js";

/** The order and timing with which a plot is drawn, as if by a pen. */
export type PlotTrace = {
  segments: MathSegment;
  /** When the pen reaches each point, from 0 to 1, for every segment. */
  arrivals: number[][];
  /** Milliseconds for the axes and grid, before the curve starts. */
  frameDuration: number;
  curveDuration: number;
};

export type PlotTraceFrame = { trace: PlotTrace; elapsed: number };

const MIN_DURATION = 3000;
const MAX_DURATION = 5000;

export function createPlotTrace(
  element: Extract<CanvasElement, { type: "mathematical" }>,
): PlotTrace {
  const segments = mathematicalSegments(element).filter(
    (segment) => segment.length > 1,
  );
  const steps = segments.map((segment) =>
    segment.map((point, index) => {
      const previous = segment[index - 1];
      return previous
        ? Math.hypot(point.x - previous.x, point.y - previous.y)
        : 0;
    }),
  );
  // Near an asymptote single steps are enormous and far off screen. Capping
  // them keeps the pen from spending the whole animation out there.
  const sorted = steps
    .flat()
    .filter((step) => step > 0)
    .sort((a, b) => a - b);
  const cap = (sorted[Math.floor(sorted.length / 2)] ?? 1) * 6;
  let length = 0;
  const costs = steps.map((lengths, s) =>
    lengths.map((step, i) => {
      const capped = Math.min(step, cap);
      length += capped;
      const a = segments[s]![i - 2];
      const b = segments[s]![i - 1];
      const c = segments[s]![i]!;
      if (!a || !b) return capped;
      let turn = Math.abs(
        Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x),
      );
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      // A hand slows down in tight bends.
      return capped * (1 + Math.min(1.5, turn * 4));
    }),
  );
  const drawing = costs.flat().reduce((sum, cost) => sum + cost, 0);
  // Lifting the pen takes a moment, but never dominates a plot of many pieces.
  const lift = Math.min(
    drawing * 0.03,
    (drawing * 0.2) / Math.max(1, segments.length - 1),
  );
  const total = Math.max(1e-9, drawing + lift * (segments.length - 1));
  let at = 0;
  const arrivals = costs.map((segment, index) => {
    if (index) at += lift;
    return segment.map((cost) => (at += cost) / total);
  });
  const { axes, grid } = element.definition.settings;
  return {
    segments,
    arrivals,
    frameDuration: axes || grid ? 500 : 0,
    curveDuration: Math.min(
      MAX_DURATION,
      Math.max(MIN_DURATION, 2400 + length * 2),
    ),
  };
}

export function plotTraceDone({ trace, elapsed }: PlotTraceFrame) {
  return elapsed >= trace.frameDuration + trace.curveDuration;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** How much of the axes and of the curve is visible, each from 0 to 1. */
export function plotTraceProgress({ trace, elapsed }: PlotTraceFrame) {
  const frame = trace.frameDuration ? clamp(elapsed / trace.frameDuration) : 1;
  const t = clamp((elapsed - trace.frameDuration) / trace.curveDuration);
  return {
    frame: 1 - (1 - frame) ** 3,
    // Mostly steady, with a soft start and stop.
    curve: t * 0.5 + (0.5 - Math.cos(t * Math.PI) / 2) * 0.5,
  };
}

/** Splits the curve at the pen into the drawn part and the part to come. */
export function splitPlotTrace(trace: PlotTrace, progress: number) {
  const drawn: MathSegment = [];
  const ahead: MathSegment = [];
  let tip: { x: number; y: number } | null = null;
  trace.segments.forEach((segment, s) => {
    const arrivals = trace.arrivals[s]!;
    if (progress >= arrivals.at(-1)!) {
      drawn.push(segment);
      tip = segment.at(-1)!;
      return;
    }
    if (progress <= arrivals[0]!) {
      ahead.push(segment);
      return;
    }
    const next = arrivals.findIndex((arrival) => arrival > progress);
    const from = segment[next - 1]!;
    const to = segment[next]!;
    const t =
      (progress - arrivals[next - 1]!) /
      (arrivals[next]! - arrivals[next - 1]!);
    tip = {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    };
    drawn.push([...segment.slice(0, next), tip]);
    ahead.push([tip, ...segment.slice(next)]);
  });
  return { drawn, ahead, tip: tip as { x: number; y: number } | null };
}
