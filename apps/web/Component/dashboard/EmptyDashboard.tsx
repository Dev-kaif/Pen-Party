"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Drawing } from "../landing/Drawing";
import { order } from "../landing/order";
import type { LayoutProps } from "./shared";

const LINES = "stroke-(--on-mark)";

/** A note with three lines, placed by its corner. */
function Note({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="landing-note">
        <path d="M0 0H72V64H0Z" fill="var(--mark)" />
        <path className={LINES} d="M12.5 18.5H58M12.5 30.5H48M12.5 42.5H38" />
      </g>
    </g>
  );
}

function Visitor({
  x,
  y,
  name,
  width,
}: {
  x: number;
  y: number;
  name: string;
  width: number;
}) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="none" fill="currentColor">
      <g className="landing-visitor">
        <g className="landing-drift">
          <path d="M0 0 21.5 8.5 12.5 12 9 21.5Z" />
          <path d={`M16 14h${width}v20h-${width}z`} />
          <text
            x={16 + width / 2}
            y={28}
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="var(--paper)"
          >
            {name}
          </text>
        </g>
      </g>
    </g>
  );
}

/** Two notes, a page, and the people at work on them. */
function Picture({ className }: { className?: string }) {
  return (
    <Drawing
      viewBox="0 0 290 160"
      label="Two people moving notes around on a canvas"
      step={90}
      delay={80}
      className={cn("[stroke-width:2]", className)}
    >
      <Note x={20} y={34} />
      <Note x={110} y={14} />
      <path pathLength={1} d="M94 62 108.5 52" />
      <path pathLength={1} d="M104 45.5 109 51.5 101.5 54" />
      <path pathLength={1} d="M200 28H268V80H200ZM200 42H268" />
      <path
        className="landing-fade stroke-(--rule) [stroke-width:1.4]"
        d="M206 48H228V74H206ZM234 52H262M234 62H254M234 72H248"
      />
      <Visitor x={72} y={82} name="Meera" width={44} />
      <Visitor x={190} y={74} name="Arjun" width={40} />
      <path
        pathLength={1}
        className="stroke-(--rule)"
        d="M40 144C52 139 62 137.5 74 137.5C100 137.5 106 146.5 126 146.5C152 146.5 164 133 188 133C212 133 218 143 235 144"
      />
      <circle
        className="landing-fade stroke-(--rule) [stroke-width:1.4]"
        cx="18"
        cy="124"
        r="5"
        fill="var(--mark)"
      />
      <path
        className="landing-fade stroke-(--rule) [stroke-width:1.4]"
        d="M144 110.5 148 120H140ZM257.5 113 267 115.5 264.5 125 255 122.5Z"
      />
    </Drawing>
  );
}

/** What the dashboard shows before there is a canvas. */
export function EmptyDashboard({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section
      aria-labelledby="empty-title"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        className,
      )}
    >
      <Picture className="h-auto w-full max-w-[min(290px,42dvh)] max-md:max-w-[min(320px,38dvh)]" />
      <h2
        id="empty-title"
        style={order(5)}
        className="dash-hand dash-rise mt-[clamp(28px,9vh,86px)] text-[42px] leading-tight max-md:mt-[clamp(8px,4dvh,36px)] max-md:text-[40px]"
      >
        No canvases yet
      </h2>
      <p
        style={order(7)}
        className="dash-rise mt-2 max-w-[330px] text-[18px] leading-[27px] text-(--hint)"
      >
        Start one and invite your team, or join someone else&apos;s with a code.
      </p>
      {children}
    </section>
  );
}

type ButtonProps = Pick<LayoutProps, "onDialog"> & { className: string };
const button =
  "landing-button cursor-pointer justify-center border-3 text-[18px]!";

export function StartButton({ onDialog, className }: ButtonProps) {
  return (
    <button
      type="button"
      onClick={() => onDialog({ kind: "create" })}
      className={cn(
        button,
        "border-(--mark-edge) bg-(--mark) text-(--on-mark) [--sweep-ink:var(--paper)] [--sweep:var(--ink)]",
        className,
      )}
    >
      Start a canvas
    </button>
  );
}

export function CodeButton({ onDialog, className }: ButtonProps) {
  return (
    <button
      type="button"
      onClick={() => onDialog({ kind: "code" })}
      className={cn(button, "border-(--rule)", className)}
    >
      Join with a code
    </button>
  );
}
