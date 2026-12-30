import { controlOf, middleOf, type Line } from "./curve.js";

/** Arrow head geometry, shared by the canvas renderer and the SVG export. */
export function arrowHead(e: Line) {
  const middle = middleOf(e);
  // A bent arrow arrives from the direction of its control point.
  const from = controlOf(e) ?? { x: e.x1, y: e.y1 };
  const angle = Math.atan2(e.y2 - from.y, e.x2 - from.x);
  const length = Math.min(
    8 + (e.strokeWidth ?? 1) * 3,
    // Short arrows keep a visible shaft.
    (Math.hypot(middle.x - e.x1, middle.y - e.y1) +
      Math.hypot(e.x2 - middle.x, e.y2 - middle.y)) *
      0.6,
  );
  const at = (offset: number, distance: number) => ({
    x: e.x2 - distance * Math.cos(angle + offset),
    y: e.y2 - distance * Math.sin(angle + offset),
  });
  return {
    base: at(0, length * 0.75),
    left: at(-Math.PI / 7, length),
    right: at(Math.PI / 7, length),
  };
}
