"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { formatCode } from "./api";

const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 8;
const TICK_MS = 60;

/**
 * Shuffles letters until the code is there, and then lets them fall into place
 * one after the other. A code that is known from the start just stands there.
 */
function useSettling(code: string | undefined) {
  const [state, setState] = useState({ code, settled: code ? LENGTH : 0 });
  const [letters, setLetters] = useState("");
  if (state.code !== code) setState({ code, settled: 0 });
  const done = state.settled >= LENGTH;
  useEffect(() => {
    if (done) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setInterval(() => {
      if (!still)
        setLetters(
          Array.from(
            { length: LENGTH },
            () => LETTERS[Math.floor(Math.random() * LETTERS.length)],
          ).join(""),
        );
      if (code)
        setState(({ settled }) => ({
          code,
          settled: still ? LENGTH : settled + 1,
        }));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [code, done]);
  return Array.from({ length: LENGTH }, (_, i) => {
    const settled = !!code && i < state.settled;
    return { settled, letter: (settled ? code[i] : letters[i]) ?? "" };
  });
}

/** The code, one box for each letter. The second half is highlighted. */
export function CodeBoxes({ code }: { code: string | undefined }) {
  return (
    <div aria-busy={!code}>
      <span role="status" className="sr-only">
        {code ? formatCode(code) : "Getting the code"}
      </span>
      <div aria-hidden className="canvas-hand grid grid-cols-4 gap-1">
        {useSettling(code).map(({ letter, settled }, i) => (
          <span
            key={i}
            data-settled={settled || undefined}
            className={cn(
              "code-box flex aspect-[7/6] items-center justify-center border-2 border-(--line) text-4xl max-md:aspect-[83/78] max-md:text-5xl",
              i >= 4 && "bg-(--mark) text-(--on-mark)",
            )}
          >
            <span>{letter}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The same in one line, for a text field. */
export function useSettlingText(code: string | undefined) {
  return formatCode(
    useSettling(code)
      .map(({ letter }) => letter || "·")
      .join(""),
  );
}
