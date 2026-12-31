"use client";

import { useLayoutEffect } from "react";
import { fontVariables } from "../landing/fonts";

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
