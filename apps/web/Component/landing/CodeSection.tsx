"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

const CODE = [..."K7PM4XQD"];

export function CodeSection() {
  const [canEdit, setCanEdit] = useState(true);
  return (
    <section className="landing-wrap grid items-center gap-14 pt-[136px] lg:grid-cols-2 lg:gap-0">
      <div>
        <h2 className="landing-h2 lg:max-w-[6.2em]">
          Eight characters <br className="lg:hidden" />
          and they’re in
        </h2>
        <p className="landing-text mt-7 max-w-[520px] lg:mt-[34px]">
          Send the code or a link. You’ll see each person’s cursor, name and
          strokes as they draw.{" "}
          <span aria-live="polite">
            {canEdit
              ? "You decide what they can do."
              : "They can watch, but not draw."}
          </span>
        </p>
        <div
          role="group"
          aria-label="What people with the code can do"
          className="mt-8 inline-flex border-3 border-(--ink)"
        >
          {[true, false].map((edit) => (
            <button
              key={String(edit)}
              type="button"
              aria-pressed={canEdit === edit}
              onClick={() => setCanEdit(edit)}
              className="landing-choice h-[51px] px-[26px] text-xl"
            >
              {edit ? "Can edit" : "Can view"}
            </button>
          ))}
        </div>
      </div>
      <div
        role="img"
        aria-label="An example code: K7PM-4XQD"
        className="landing-hand grid grid-cols-4 gap-3"
      >
        {CODE.map((letter, i) => (
          <span
            key={letter}
            className={cn(
              "flex aspect-[79/97] items-center justify-center border-3 border-(--ink) text-[54px] leading-none md:text-[min(14vw,112px)] lg:aspect-[154/192] lg:text-[min(7.8vw,112px)]",
              i > 3 && "bg-(--mark) text-(--on-mark)",
            )}
          >
            {letter}
          </span>
        ))}
      </div>
    </section>
  );
}
