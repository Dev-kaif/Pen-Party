import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** A pen scribbling back and forth, for buttons and lines of text. */
export function Scribble({
  size = 20,
  label,
  className,
}: {
  size?: number;
  /** Only where no text beside it says what goes on. */
  label?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 28 20"
      width={size * 1.4}
      height={size}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={!label}
      className={cn("scribble shrink-0", className)}
    >
      <path
        pathLength={1}
        d="M3 13C5 5 9 3 9.500 7S6 17 9 16.500S14 3.500 16 5.500S12 17 15.500 16.500S20 4 22 6S20 15 25 13"
      />
    </svg>
  );
}

/** One closed curve after another, each drawn by a pen that runs along it. */
const curve = (at: (turn: number) => [number, number]) =>
  `M${Array.from({ length: 181 }, (_, i) =>
    at((i / 180) * 2 * Math.PI)
      .map((value) => value.toFixed(1))
      .join(" "),
  ).join("L")}Z`;
const FIGURES = [
  // A rose with five petals.
  curve((t) => {
    const r = 52 * Math.cos(2.5 * t);
    return [80 + r * Math.cos(t / 2), 60 + r * Math.sin(t / 2)];
  }),
  // A heart.
  curve((t) => [
    80 + 3 * 16 * Math.sin(t) ** 3,
    56 -
      3 *
        (13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t)),
  ]),
  // A star.
  curve((t) => [
    80 + 30 * Math.cos(2 * t) + 20 * Math.cos(3 * t),
    60 + 30 * Math.sin(2 * t) - 20 * Math.sin(3 * t),
  ]),
];

/** For a whole picture or page that is on its way. */
export function Sketching({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 160 120"
      role="img"
      aria-label={label}
      className={cn("sketching", className)}
    >
      {FIGURES.map((d, i) => (
        <g key={d} style={{ "--turn": i } as CSSProperties}>
          <path d={d} pathLength={1} />
          <path
            d="M0 0L5.500 16L8.500 9.500L15 7Z"
            className="sketching-pen"
            style={{ offsetPath: `path("${d}")` }}
          />
        </g>
      ))}
    </svg>
  );
}

/** The same with words below it, in the middle of whatever it is in. */
export function Opening({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center gap-4 text-(--ink)",
        className,
      )}
    >
      <Sketching label="" className="w-44" />
      <p className="canvas-hand relative max-w-[80vw] truncate px-2 text-2xl">
        {children}
      </p>
    </div>
  );
}
