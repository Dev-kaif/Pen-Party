import { useLayoutEffect, useRef } from "react";

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

/**
 * Brings the rows of a list in one after another the first time. After that,
 * new rows fade in, and with `slides` the others move to their new places.
 */
export function useListMotion(
  ids: number[],
  { instant, slides }: { instant: boolean; slides: boolean },
) {
  const list = useRef<HTMLUListElement>(null);
  const places = useRef<Map<number, number> | null>(null);
  const key = ids.join();
  const options = useRef({ instant, slides });
  useLayoutEffect(() => {
    options.current = { instant, slides };
  });

  useLayoutEffect(() => {
    if (!list.current || !key) {
      // An empty list is a place to come from, but not before it has loaded.
      if (places.current) places.current = new Map();
      return;
    }
    const before = places.current;
    const { instant, slides } = options.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const order = key.split(",").map(Number);
    const rows = [...list.current.children] as HTMLElement[];
    places.current = new Map(rows.map((row, i) => [order[i]!, row.offsetTop]));
    if (instant) return;
    rows.forEach((row, i) => {
      const from = before?.get(order[i]!);
      if (from === undefined)
        row.animate(
          { opacity: [0, 1], translate: [still ? "0" : "0 10px", "0"] },
          {
            duration: before ? 200 : 320,
            delay: before ? 0 : Math.min(i, 8) * 35,
            easing: EASE_OUT,
            fill: "backwards",
          },
        );
      else if (slides && !still && from !== row.offsetTop)
        row.animate(
          { translate: [`0 ${from - row.offsetTop}px`, "0"] },
          { duration: 240, easing: EASE_OUT },
        );
    });
  }, [key]);

  return list;
}
