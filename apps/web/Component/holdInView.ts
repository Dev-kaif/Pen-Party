/** How long opening and closing takes, and a little more. */
const SETTLE_MS = 400;
const MARGIN = 12;

/**
 * Something above closes as this opens, which could carry it off the top of
 * the screen. This scrolls along, so that what was pressed stays visible.
 */
export function holdInView(element: HTMLElement) {
  const end = performance.now() + SETTLE_MS;
  const step = (now: number) => {
    const { top } = element.getBoundingClientRect();
    if (top < MARGIN)
      window.scrollBy({ top: top - MARGIN, behavior: "instant" });
    if (now < end) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
