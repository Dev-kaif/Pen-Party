"use client";

import { cn } from "@/lib/utils";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import Link from "next/link";
import { useUser } from "../auth/session";
import { links } from "./links";
import { order } from "./order";
import { StartButton } from "./StartButton";

const DEMO_URL = "https://www.youtube.com/watch?v=UU-s-GS0FT8";

export function Hero() {
  const user = useUser();
  return (
    <header className="landing-wrap">
      <nav
        aria-label="Main"
        className="flex h-26 items-center justify-between text-lg font-medium"
      >
        <Link
          href="/"
          className="flex items-center text-[26px] leading-9.25 font-bold tracking-tighter"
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
          <ThemeSwitch className="h-12.25 w-21 max-[379px]:w-18" />
          {/* Phones have room for one of the two. */}
          {!user && (
            <Link
              href="/auth?login=true"
              className="landing-link max-md:flex max-md:h-12.25 max-md:items-center max-md:border-3 max-md:border-(--ink) max-md:px-4 max-md:font-bold max-md:whitespace-nowrap max-[379px]:px-2.5!"
            >
              Log in
            </Link>
          )}
          <Link
            href={user ? "/Dashboard" : "/auth"}
            className={cn(
              "landing-press flex h-12.25 items-center bg-(--ink) px-3.5 whitespace-nowrap text-(--paper) md:px-5",
              !user && "max-md:hidden",
            )}
          >
            {user ? "Dashboard" : "Get started"}
          </Link>
        </div>
      </nav>

      <h1 className="pt-9 text-[min(13.85vw,192px)] leading-[0.95] font-bold tracking-[-0.067em] whitespace-nowrap md:pt-18.25">
        <span className="landing-in block">Everyone on</span>{" "}
        <span style={order(1)} className="landing-in block">
          the{" "}
          <span className="landing-marker relative inline-block">
            <span className="relative">same page</span>
            <span
              aria-hidden
              className="landing-cursor-in absolute top-[97%] left-[95%] hidden tracking-normal xl:block"
            >
              <span className="landing-drift block">
                <svg viewBox="0 0 40 40" className="size-9.75 fill-current">
                  <path d="M0 0 38 15 22 21 16 37Z" />
                </svg>
                <span className="absolute top-8 left-8 flex h-10 items-center bg-(--ink) px-3.75 text-[21px] leading-none text-(--paper)">
                  Meera
                </span>
              </span>
            </span>
          </span>
        </span>
      </h1>

      <div className="mt-17.5 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <p
          style={order(3)}
          className="landing-in max-w-165 text-[25px] leading-8.75"
        >
          SketchWiz is a live canvas for planning, sketching and explaining
          things together. Open one, send the code, and start drawing.
        </p>
        <div
          style={order(4)}
          className="landing-in flex shrink-0 flex-wrap gap-3"
        >
          <StartButton className="bg-(--ink) text-(--paper)" />
          <a
            href={DEMO_URL}
            target="_blank"
            rel="noreferrer"
            className="landing-button border-3 border-(--ink) px-6.75!"
          >
            Watch the demo
          </a>
        </div>
      </div>
    </header>
  );
}
