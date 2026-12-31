"use client";

import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { revealTheme } from "./reveal";
import { setTheme, useTheme } from "./theme";

/**
 * Sun and moon, with the current one highlighted. The styles in globals.css
 * read the theme from the page, so it is right before React runs.
 */
export function ThemeSwitch({
  dark,
  onChange = (dark) => setTheme(dark ? "dark" : "light"),
  className,
}: {
  /** What to show when that can differ from the theme, as on a canvas. */
  dark?: boolean;
  onChange?: (dark: boolean) => void;
  className?: string;
}) {
  const theme = useTheme();
  const on = dark ?? theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Dark mode"
      title={on ? "Switch to light" : "Switch to dark"}
      data-dark={dark}
      onClick={(event) => revealTheme(event.currentTarget, () => onChange(!on))}
      className={cn(
        "theme-switch relative isolate grid shrink-0 cursor-pointer grid-cols-2 border-2 border-(--ink) bg-(--paper) text-(--ink)",
        className,
      )}
    >
      <span>
        <Sun aria-hidden />
      </span>
      <span>
        <Moon aria-hidden />
      </span>
    </button>
  );
}
