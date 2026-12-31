import type { CSSProperties, MouseEvent } from "react";
import { cn } from "@/lib/utils";

/** The yellow behind the chosen one of several, which slides to the next. */
export function Highlight({
  at,
  instant,
  className,
}: {
  at: number;
  instant: boolean;
  /** Its size, and `--y` and `--x` when there is more than one row. */
  className: string;
}) {
  return (
    <span
      aria-hidden
      data-instant={instant || undefined}
      style={{ "--at": at } as CSSProperties}
      className={cn("landing-highlight", className)}
    />
  );
}

/** Buttons are also "clicked" with Enter and Space. Keys should not animate. */
export const isKeyboard = (event: MouseEvent) => event.detail === 0;
