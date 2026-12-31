import { Drawing, Hand, Rocket } from "./drawings";

const abilities = [
  {
    title: "Generate a drawing",
    text: "Say what you need. It arrives as shapes, not a flat picture, so anyone can edit it.",
    label: "The words “a house by a tree” and the drawing made from them",
    drawing: (
      <>
        <Hand x={0} y={76} size={36} light>
          “a house by a tree”
        </Hand>
        <g stroke="var(--mark)">
          <path d="M10 269h361M53 269v-86l65-53 66 53v86M101 269v-52h34v52M276 269v-58" />
          <ellipse cx="275" cy="168" rx="40" ry="43" />
        </g>
      </>
    ),
  },
  {
    title: "Improve a rough sketch",
    text: "Select the scribble and get a clean version back, still made of shapes.",
    label: "A scribbled rocket and the clean version of it",
    drawing: (
      <>
        <path d="M72 56C48 82 34 112 40 157 37 178 42 200 45 220L98 214C105 190 109 160 109 140 108 105 92 76 71 58" />
        <path d="M66 120C56 124 54 146 71 147 90 147 88 116 65 121" />
        <path d="M42 168C20 178 11 206 15 240L49 214M102 164C124 176 134 206 127 236L95 212" />
        <path d="M57 226C55 250 66 260 72 278 78 262 91 246 87 222" />
        <path d="M142 166h46m-17-15 17 15-17 15" />
        <g
          transform="translate(253 164) scale(1.44)"
          strokeWidth="2.8"
          stroke="var(--mark)"
        >
          <Rocket />
        </g>
      </>
    ),
  },
  {
    title: "Solve a problem",
    text: "Write a sum or draw a physics question. Keep the answer or wipe it.",
    label: "3 × 240 + 90, answered with 810",
    drawing: (
      <>
        <Hand x={0} y={139} size={56} light>
          3 × 240 + 90
        </Hand>
        <path d="m0 175 238-6 4 99-242 6z" fill="var(--mark)" stroke="none" />
        <Hand x={20} y={251} size={88} onMark light>
          = 810
        </Hand>
      </>
    ),
  },
];

export function AiSection() {
  return (
    <section id="ai" className="bg-(--band) text-(--band-ink)">
      <div className="landing-wrap py-[120px]">
        <h2 className="landing-h2 leading-[1.1]!">
          Ask the AI.
          <br />
          It answers in{" "}
          <span className="bg-(--mark) px-[0.07em] text-(--on-mark)">
            yellow
          </span>
        </h2>
        <p className="landing-text mt-7 max-w-[560px] text-(--band-text)">
          It only steps in when someone asks, and its work is always marked, so
          nobody mistakes it for a teammate’s.
        </p>
        <div className="mt-[72px] grid gap-14 md:grid-cols-3 md:gap-12">
          {abilities.map(({ title, text, label, drawing }) => (
            <article key={title} className="border-t-2 border-(--band-rule)">
              <Drawing
                viewBox="0 0 400 300"
                label={label}
                className="block h-auto w-full overflow-visible"
              >
                {drawing}
              </Drawing>
              <h3 className="landing-h3 mt-5 text-[29px]!">{title}</h3>
              <p className="landing-text mt-1 text-(--band-text)">{text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
