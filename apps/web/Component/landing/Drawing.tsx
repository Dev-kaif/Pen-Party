"use client";

import { useLayoutEffect, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useView } from "./Reveal";

/** A picture that is drawn piece by piece, in order, when it is scrolled to. */
export function Drawing({
  viewBox,
  label,
  className,
  step = 60,
  delay = 0,
  instant,
  children,
}: {
  viewBox: string;
  label: string;
  className?: string;
  /** Milliseconds from one piece to the next. */
  step?: number;
  delay?: number;
  /** Shows it finished. */
  instant?: boolean;
  children: ReactNode;
}) {
  const [ref, view] = useView<SVGSVGElement>();
  useLayoutEffect(() => {
    [...ref.current!.children].forEach((piece, i) =>
      (piece as SVGElement).style.setProperty("--i", String(i)),
    );
  }, [ref]);
  return (
    <svg
      ref={ref}
      viewBox={viewBox}
      role="img"
      aria-label={label}
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-view={view}
      data-instant={instant || undefined}
      style={
        { "--step": `${step}ms`, "--delay": `${delay}ms` } as CSSProperties
      }
      className={cn("landing-drawing", className)}
    >
      {children}
    </svg>
  );
}
