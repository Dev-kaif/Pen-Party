import type { ReactNode } from "react";

/** Handwriting inside a drawing. Several lines are stacked. */
export function Hand({
  x,
  y,
  size,
  children,
  center,
  onMark,
  light,
}: {
  x: number;
  y: number;
  size: number;
  children: string;
  center?: boolean;
  onMark?: boolean;
  light?: boolean;
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={light ? 400 : 700}
      stroke="none"
      fill={onMark ? "var(--on-mark)" : "currentColor"}
      textAnchor={center ? "middle" : undefined}
      className="landing-hand"
    >
      {children.split("\n").map((line, i) => (
        <tspan key={line} x={x} dy={i ? size * 1.2 : 0}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** A square note, placed by its center. */
export function Note({
  x,
  y,
  turn,
  children,
}: {
  x: number;
  y: number;
  turn: number;
  children: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path d="M-77-77H77V77H-77Z" fill="var(--mark)" stroke="none" />
      <Hand x={-58} y={-10} size={27} onMark>
        {children}
      </Hand>
    </g>
  );
}

/** Someone's cursor with their name. */
export function Cursor({
  x,
  y,
  name,
  width = 83,
}: {
  x: number;
  y: number;
  name: string;
  width?: number;
}) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="none" fill="currentColor">
      <path d="M0 0 30 12 17 17 12 30Z" />
      <path d={`M24 26h${width}v37h-${width}z`} />
      <text
        x={24 + width / 2}
        y={51}
        textAnchor="middle"
        fontSize="20"
        fontWeight="700"
        fill="var(--stage)"
      >
        {name}
      </text>
    </g>
  );
}

/** The clean rocket, 108 wide and 160 high around its middle. */
export function Rocket() {
  return (
    <>
      <path d="M0-76C-20-56-30-34-30-8L-24 38H24L30-8C30-34 20-56 0-76Z" />
      <circle cy="-24" r="13" />
      <path d="M-29-1-54 25V56L-24 36M29-1 54 25V56L24 36" />
      <path d="M-15 44C-15 62-5 70 0 84 5 70 15 62 15 44" />
    </>
  );
}

export function Drawing({
  viewBox,
  label,
  className,
  children,
}: {
  viewBox: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox={viewBox}
      role="img"
      aria-label={label}
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}
