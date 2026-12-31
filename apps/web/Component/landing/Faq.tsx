import { Plus } from "lucide-react";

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

export function Faq() {
  return (
    <section
      id="faq"
      className="landing-wrap grid gap-10 pt-[120px] pb-[136px] lg:grid-cols-[445fr_779fr] lg:gap-[72px]"
    >
      <h2 className="landing-h2">Good questions</h2>
      <div className="border-b-2 border-(--rule)">
        {questions.map(({ question, answer }, i) => (
          <details
            key={question}
            open={i === 0}
            className="landing-faq border-t-2 border-(--rule)"
          >
            <summary className="flex cursor-pointer items-center justify-between gap-6 py-[25px] text-[23px] leading-[27px] font-bold tracking-[-0.03em] md:text-[31px] md:leading-[34px] md:tracking-[-0.045em]">
              {question}
              <Plus
                aria-hidden
                strokeWidth={2.5}
                className="mr-0.5 size-7 shrink-0"
              />
            </summary>
            <p className="landing-text -mt-3 pb-[25px]">{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
