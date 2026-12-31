"use client";

import { cn } from "@/lib/utils";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import Link from "next/link";
import { useUser } from "../auth/session";
import { StartButton } from "./StartButton";

const DEMO_URL = "https://www.youtube.com/watch?v=UU-s-GS0FT8";

const links = [
  { href: "#uses", label: "Uses" },
  { href: "#tools", label: "Tools" },
  { href: "#ai", label: "AI" },
  { href: "#faq", label: "FAQ" },
];

export function Hero() {
  const user = useUser();
  return (
    <header className="landing-wrap">
      <nav
        aria-label="Main"
        className="flex h-[104px] items-center justify-between text-lg font-medium"
      >
        <Link
          href="/"
          className="flex items-center text-[26px] leading-[37px] font-bold tracking-[-0.05em]"
        >
          <span className="bg-(--mark) px-2 text-(--on-mark)">Sketch</span>
          Wiz
        </Link>
        <div className="hidden gap-8 md:flex">
          {links.map(({ href, label }) => (
            <a key={href} href={href} className="landing-link">
              {label}
            </a>
          ))}
        </div>
        <div className="flex items-center justify-end gap-3.5 max-[379px]:gap-2 md:gap-6">
          <ThemeSwitch className="h-[49px] w-[84px] max-[379px]:w-[72px]" />
          {/* Phones have room for one of the two. */}
          {!user && (
            <Link
              href="/auth?login=true"
              className="landing-link max-md:flex max-md:h-[49px] max-md:items-center max-md:border-3 max-md:border-(--ink) max-md:px-4 max-md:font-bold max-md:whitespace-nowrap max-[379px]:px-2.5!"
            >
              Log in
            </Link>
          )}
          <Link
            href={user ? "/Dashboard" : "/auth"}
            className={cn(
              "landing-press flex h-[49px] items-center bg-(--ink) px-3.5 whitespace-nowrap text-(--paper) md:px-5",
              !user && "max-md:hidden",
            )}
          >
            {user ? "Dashboard" : "Get started"}
          </Link>
        </div>
      </nav>

      <h1 className="pt-9 text-[min(13.85vw,192px)] leading-[0.95] font-bold tracking-[-0.067em] whitespace-nowrap md:pt-[73px]">
        Everyone on
        <br />
        the{" "}
        <span className="landing-marker relative inline-block">
          <span className="relative">same page</span>
          <span
            aria-hidden
            className="landing-cursor-in absolute top-[97%] left-[95%] hidden tracking-normal xl:block"
          >
            <svg viewBox="0 0 40 40" className="size-[39px] fill-current">
              <path d="M0 0 38 15 22 21 16 37Z" />
            </svg>
            <span className="absolute top-8 left-8 flex h-10 items-center bg-(--ink) px-[15px] text-[21px] leading-none text-(--paper)">
              Meera
            </span>
          </span>
        </span>
      </h1>

      <div className="mt-[70px] flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <p className="max-w-[660px] text-[25px] leading-[35px]">
          SketchWiz is a live canvas for planning, sketching and explaining
          things together. Open one, send the code, and start drawing.
        </p>
        <div className="flex shrink-0 flex-wrap gap-3">
          <StartButton className="bg-(--ink) text-(--paper)" />
          <a
            href={DEMO_URL}
            target="_blank"
            rel="noreferrer"
            className="landing-button border-3 border-(--ink) px-[27px]!"
          >
            Watch the demo
          </a>
        </div>
      </div>
    </header>
  );
}
