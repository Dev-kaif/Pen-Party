import { flushSync } from "react-dom";

/**
 * Changes the theme of the whole page at once, as a circle that opens from
 * the switch. Browsers that cannot do that just change it. The styles are
 * under "::view-transition" in globals.css.
 */
export function revealTheme(from: Element, change: () => void) {
  if (!document.startViewTransition) return change();
  const page = document.documentElement;
  const box = from.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  // To the farthest corner.
  const radius = Math.hypot(
    Math.max(x, innerWidth - x),
    Math.max(y, innerHeight - y),
  );
  page.style.setProperty("--reveal-at", `${x}px ${y}px`);
  page.style.setProperty("--reveal-to", `${radius}px`);
  page.dataset.reveal = "";
  const transition = document.startViewTransition(() => flushSync(change));
  latest = transition;
  // Pressed again before it was done, or the tab was hidden. The theme has
  // changed all the same.
  transition.ready.catch(() => {});
  void transition.finished.finally(() => {
    if (latest === transition) delete page.dataset.reveal;
  });
}

let latest: ViewTransition | undefined;
