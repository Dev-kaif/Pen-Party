import { Fragment } from "react";
import { links } from "./links";
import { order } from "./order";
import { Reveal } from "./Reveal";
import { StartButton } from "./StartButton";

const REPO_URL = "https://github.com/Dev-kaif/SketchWiz-Ai";
const AUTHOR_URL = "https://www.devkaif.com/";

export function Footer() {
  return (
    <Reveal
      as="footer"
      className="border-t-2 border-(--foot-edge) bg-(--foot) text-(--ink)"
    >
      <div className="landing-wrap pt-[72px] pb-2 md:pt-[84px]">
        <h2 className="text-[min(14.2vw,140px)] leading-[0.95] font-black tracking-[-0.073em]">
          {["Draw", "with", "us"].map((word, i) => (
            <Fragment key={word}>
              <span style={order(i)} className="landing-rise landing-word">
                {word}
              </span>{" "}
            </Fragment>
          ))}
        </h2>
        <div
          style={order(3)}
          className="landing-rise mt-9 flex flex-col items-start gap-4 md:flex-row md:items-center md:gap-5"
        >
          <StartButton className="h-[52px]! bg-(--foot-button) px-7! text-base! text-(--foot-button-ink) [--sweep-ink:#111111] [--sweep:#ffffff]" />
          <p className="text-[15px] text-(--foot-text)">
            Free to start, no credit card needed.
          </p>
        </div>

        <div className="mt-[72px] flex min-h-[106px] items-center justify-between gap-6 border-y-2 border-(--foot-rule) py-5 md:mt-20">
          <nav aria-label="Footer" className="flex flex-wrap gap-x-8">
            {links.map(({ label, href }) => (
              <a
                key={href}
                href={href}
                className="flex h-11 items-center text-[15px] font-semibold"
              >
                <span className="landing-link">{label}</span>
              </a>
            ))}
          </nav>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="landing-icon -mr-3 grid size-11 shrink-0 place-items-center"
          >
            <span className="sr-only">Pen Party on GitHub</span>
            <svg
              viewBox="0 0 24 24"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-[21px]"
            >
              <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
              <path d="M9 18c-4.51 2-5-2-7-2" />
            </svg>
          </a>
        </div>
        <div className="flex h-[66px] items-center justify-between gap-6 text-sm text-(--foot-text)">
          <p>© 2026 Pen Party</p>
          <a
            href={AUTHOR_URL}
            target="_blank"
            rel="author noreferrer"
            className="flex h-11 items-center"
          >
            <span className="landing-link">Made by Kaif</span>
          </a>
        </div>
      </div>
    </Reveal>
  );
}
