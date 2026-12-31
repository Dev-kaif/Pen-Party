"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { fontVariables } from "../landing/fonts";

/** Whether the device asks for dark colors. */
export function useDeviceDark() {
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const read = () => setDark(query.matches);
    read();
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);
  return dark;
}

/**
 * Colors the panels to suit the background. Set on the body, because menus and
 * dialogs open outside the page.
 */
export function useCanvasTheme(light: boolean) {
  useLayoutEffect(() => {
    document.body.dataset.canvas = light ? "light" : "dark";
    document.body.classList.add(...fontVariables);
    return () => {
      delete document.body.dataset.canvas;
      document.body.classList.remove(...fontVariables);
    };
  }, [light]);
}
