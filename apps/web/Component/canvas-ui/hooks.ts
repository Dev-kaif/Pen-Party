"use client";

import { useEffect, useRef, useState } from "react";
import { onCanvasEvent, type CanvasViewport } from "../canvas Logic/events";

/** Subscribes for the lifetime of the component, always calling the latest handler. */
export function useCanvasEvent<K extends Parameters<typeof onCanvasEvent>[0]>(
  name: K,
  handler: Parameters<typeof onCanvasEvent<K>>[1],
) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(
    () => onCanvasEvent(name, (detail) => latest.current(detail)),
    [name],
  );
}

/** The current view, limited to about 12 React updates a second. */
export function useViewport() {
  const [viewport, setViewport] = useState<CanvasViewport | null>(null);
  useEffect(() => {
    let updatedAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest: CanvasViewport;
    const flush = () => {
      timer = undefined;
      updatedAt = performance.now();
      setViewport(latest);
    };
    const stop = onCanvasEvent("viewport", (detail) => {
      latest = detail;
      timer ??= setTimeout(
        flush,
        Math.max(0, 80 - (performance.now() - updatedAt)),
      );
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, []);
  return viewport;
}
