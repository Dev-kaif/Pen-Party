"use client";

import { useEffect, useRef, useState } from "react";
import { Fold } from "../Fold";
import { holdInView } from "../holdInView";
import { order } from "./order";
import { Reveal } from "./Reveal";

const questions = [
  {
    question: "What is SketchWiz?",
    answer:
      "A canvas you draw on with other people, live, with AI to help when you ask.",
  },
  {
    question: "How does live drawing work?",
    answer:
      "Everyone in a room sees the same canvas. Strokes and cursors show up for the others while you draw, and the drawing is saved as you go.",
  },
  {
    question: "Is my data secure?",
    answer:
      "Only people with your room’s code can join, and you can remove someone or change the code at any time. Your own AI key stays in your browser and never reaches our servers.",
  },
  {
    question: "Can I use it for commercial work?",
    answer: "Yes. Use it for client work, at your company or in class.",
  },
];

/**
 * Keeps the room the longest answer needs, so that the page below stays where
 * it is whichever answer is open.
 */
function useSteadyHeight() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Kept, as it can be measured once more while the page is being left.
    const outer = box.current;
    const list = outer?.firstElementChild as HTMLElement | null;
    if (!outer || !list) return;
    const answers = [...list.querySelectorAll<HTMLElement>("[data-answer]")];
    const folds = [...list.querySelectorAll<HTMLElement>(".fold")];
    const measure = () => {
      const open = folds.reduce((sum, fold) => sum + fold.offsetHeight, 0);
      const tallest = Math.max(...answers.map((el) => el.offsetHeight));
      outer.style.minHeight = `${list.offsetHeight - open + tallest}px`;
    };
    // The answers change size with the window and once the font has loaded.
    const observer = new ResizeObserver(measure);
    answers.forEach((answer) => observer.observe(answer));
    return () => observer.disconnect();
  }, []);
  return box;
}

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  const box = useSteadyHeight();
  return (
    <Reveal
      as="section"
      id="faq"
      className="landing-wrap grid gap-10 pt-[120px] pb-[136px] lg:grid-cols-[445fr_779fr] lg:gap-[72px]"
    >
      <h2 className="landing-rise landing-h2">Good questions</h2>
      <div ref={box} style={order(1)} className="landing-rise">
        <div className="border-b-2 border-(--rule)">
          {questions.map(({ question, answer }, i) => (
            <div key={question} className="border-t-2 border-(--rule) pb-3">
              <h3>
                <button
                  type="button"
                  id={`question-${i}`}
                  aria-expanded={open === i}
                  aria-controls={`answer-${i}`}
                  onClick={(event) => {
                    setOpen(open === i ? null : i);
                    if (open !== i) holdInView(event.currentTarget);
                  }}
                  className="landing-question flex w-full cursor-pointer items-center justify-between gap-6 pt-[25px] pb-[13px] text-left text-[23px] leading-[27px] font-bold tracking-[-0.03em] md:text-[31px] md:leading-[34px] md:tracking-[-0.045em]"
                >
                  {question}
                  <svg
                    aria-hidden
                    viewBox="0 0 28 28"
                    className="mr-0.5 size-7 shrink-0 fill-none stroke-current stroke-3"
                  >
                    <path d="M5 14h18" />
                    <path d="M14 5v18" />
                  </svg>
                </button>
              </h3>
              <Fold open={open === i} className="landing-answer">
                <div
                  data-answer
                  id={`answer-${i}`}
                  role="region"
                  aria-labelledby={`question-${i}`}
                  className="pb-[13px]"
                >
                  <p className="landing-text">{answer}</p>
                </div>
              </Fold>
            </div>
          ))}
        </div>
      </div>
    </Reveal>
  );
}
