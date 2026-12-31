/** The arrow of everyone on the canvas, with its tip at 1,1. */
export const ARROW_PATH = "M1 1l5.2 16 3-6.3L16 8.4 1 1Z";

const INK = "#111110";
const MARK = "#ffeb3b";

const cursor = (
  size: number,
  [x, y]: [number, number],
  drawing: string,
  fallback: string,
) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" stroke-linejoin="round">${drawing}</svg>`,
  )}") ${x} ${y}, ${fallback}`;

/** Yellow with a dark edge, so that it shows on any background. */
const line = (d: string) =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="4.5"/><path d="${d}" fill="none" stroke="${MARK}" stroke-width="2"/>`;

/** Your own cursors. Hands and resizing keep the ones people know. */
export const OWN_CURSORS = {
  arrow: cursor(
    24,
    [2, 2],
    `<path transform="translate(.8 .8) scale(1.2)" d="${ARROW_PATH}" fill="${MARK}" stroke="${INK}" stroke-width="1.5"/>`,
    "default",
  ),
  cross: cursor(25, [12, 12], line("M12.5 2v21M2 12.5h21"), "crosshair"),
  text: cursor(
    24,
    [12, 12],
    line(
      "M8 3h2.5q1.5 0 1.5 1.5v15q0 1.5-1.5 1.5H8M16 3h-2.5q-1.5 0-1.5 1.5v15q0 1.5 1.5 1.5H16",
    ),
    "text",
  ),
};
