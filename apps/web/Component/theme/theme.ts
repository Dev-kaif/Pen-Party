import { useSyncExternalStore } from "react";
import { DEVICE_DARK, KEY } from "./script";

export type Theme = "light" | "dark";

const current = () => document.documentElement.dataset.theme as Theme;

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

/** Null until the page runs in the browser. */
export const useTheme = () =>
  useSyncExternalStore<Theme | null>(subscribe, current, () => null);

export function setTheme(theme: Theme) {
  const device: Theme = matchMedia(DEVICE_DARK).matches ? "dark" : "light";
  try {
    // Choosing what the device uses anyway means following it again.
    if (theme === device) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Only for this page when storage is blocked.
  }
  document.documentElement.dataset.theme = theme;
}
