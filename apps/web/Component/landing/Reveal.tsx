"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from "react";

/**
 * Where an element is, for `data-view`: "wait" until it is scrolled to, then
 * "in" or "out". Unset before the scripts run, so nothing depends on them.
 */
export function useView<T extends Element>() {
  const ref = useRef<T>(null);
  const [view, setView] = useState<"wait" | "in" | "out">();
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.at(-1)!.isIntersecting;
        setView((view) =>
          visible ? "in" : !view || view === "wait" ? "wait" : "out",
        );
      },
      // A little late, so that the start is not missed.
      { rootMargin: "0px 0px -15% 0px" },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return [ref, view] as const;
}

/** What is marked with a `landing-*` motion inside of it plays on arrival. */
export function Reveal({
  as = "div",
  ...props
}: ComponentPropsWithoutRef<"div"> & {
  as?: "div" | "section" | "ul" | "footer";
}) {
  const [ref, view] = useView<HTMLDivElement>();
  const Tag = as as "div";
  return <Tag ref={ref} data-view={view} {...props} />;
}
