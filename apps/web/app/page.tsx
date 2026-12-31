import { AiSection } from "../Component/landing/AiSection";
import { landingTheme } from "../Component/landing/fonts";
import { Faq } from "../Component/landing/Faq";
import { Hero } from "../Component/landing/Hero";
import { CodeSection } from "../Component/landing/CodeSection";
import { StartButton } from "../Component/landing/StartButton";
import { ToolKeys } from "../Component/landing/ToolKeys";
import { UseCases } from "../Component/landing/UseCases";

const extras = [
  {
    title: "Paste anything in",
    text: "Images, text and SVG files land on the canvas, ready to draw over.",
  },
  {
    title: "Take it with you",
    text: "Export the whole canvas, or only what you selected, as PNG or SVG.",
  },
  {
    title: "Use your own AI key",
    text: "Already have one? Add it and SketchWiz will use that.",
  },
];

export default function LandingPage() {
  return (
    <div className={landingTheme}>
      <Hero />
      <main>
        <UseCases />
        <CodeSection />
        <ToolKeys />
        <AiSection />
        <section className="landing-wrap grid gap-8 pt-[118px] md:grid-cols-3 md:gap-12">
          {extras.map(({ title, text }) => (
            <div key={title}>
              <h3 className="landing-h3">{title}</h3>
              <p className="landing-text mt-1">{text}</p>
            </div>
          ))}
        </section>
        <Faq />
      </main>
      <footer className="bg-(--cta) text-(--cta-ink)">
        <div className="landing-wrap pt-[100px] pb-8">
          <h2 className="text-[min(14.2vw,204px)] leading-[0.95] font-bold tracking-[-0.073em]">
            Draw with us
          </h2>
          <div className="mt-[50px] flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
            <StartButton className="bg-(--cta-button) text-(--cta-button-ink)" />
            <p className="landing-text">
              Free to start, no credit card needed.
            </p>
          </div>
          <p className="mt-[88px] text-base">
            © 2026 SketchWiz. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
