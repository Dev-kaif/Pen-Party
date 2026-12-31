import type { Metadata } from "next";
import { AiSection } from "../Component/landing/AiSection";
import { landingTheme } from "../Component/landing/fonts";
import { Faq } from "../Component/landing/Faq";
import { Footer } from "../Component/landing/Footer";
import { Hero } from "../Component/landing/Hero";
import { order } from "../Component/landing/order";
import { Reveal } from "../Component/landing/Reveal";
import { CodeSection } from "../Component/landing/CodeSection";
import { StructuredData } from "../Component/landing/StructuredData";
import { ToolKeys } from "../Component/landing/ToolKeys";
import { UseCases } from "../Component/landing/UseCases";
import { SITE_TITLE } from "../lib/site";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  alternates: { canonical: "/" },
};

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
    text: "Already have one? Add it and Pen Party will use that.",
  },
];

export default function LandingPage() {
  return (
    <div className={landingTheme}>
      <StructuredData />
      <Hero />
      <main>
        <UseCases />
        <CodeSection />
        <ToolKeys />
        <AiSection />
        <Reveal
          as="section"
          className="landing-wrap grid gap-8 pt-29.5 md:grid-cols-3 md:gap-12"
        >
          {extras.map(({ title, text }, i) => (
            <div key={title} style={order(i)} className="landing-rise">
              <h3 className="landing-h3">{title}</h3>
              <p className="landing-text mt-1">{text}</p>
            </div>
          ))}
        </Reveal>
        <Faq />
      </main>
      <Footer />
    </div>
  );
}
