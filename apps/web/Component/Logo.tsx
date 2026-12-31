import Link from "next/link";
import { cn } from "@/lib/utils";

/** Links to the landing page. Everything scales with the size of the text. */
export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="Pen Party"
      className={cn(
        "flex shrink-0 items-center text-[26px] leading-[1.27] font-extrabold tracking-[-0.05em]",
        className,
      )}
    >
      <span className="bg-(--mark) pr-[.13em] pl-[.17em] text-(--on-mark)">
        pen
      </span>
      <span className="pl-[.02em]">party</span>
    </Link>
  );
}
