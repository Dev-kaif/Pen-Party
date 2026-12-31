import type { ReactNode } from "react";

/** Slides open and shut. What is inside cannot be reached while it is shut. */
export function Fold({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      inert={!open}
      data-open={open || undefined}
      className={`fold ${className ?? ""}`}
    >
      <div className="min-h-0">{children}</div>
    </div>
  );
}
