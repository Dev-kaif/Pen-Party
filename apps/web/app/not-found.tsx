import type { Metadata } from "next";
import Link from "next/link";
import { landingTheme } from "@/Component/landing/fonts";
import { order } from "@/Component/landing/order";
import { StartButton } from "@/Component/landing/StartButton";
import { Logo } from "@/Component/Logo";
import { LostScene } from "@/Component/not-found/LostScene";
import { ThemeSwitch } from "@/Component/theme/ThemeSwitch";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className={`${landingTheme} auth-page flex flex-col`}>
      <header className="flex items-center justify-between px-5 pt-5 md:px-8 md:pt-[27px]">
        <Logo />
        <ThemeSwitch className="h-11 w-19" />
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-5 pt-6 pb-12 text-center md:pb-16">
        <LostScene />
        <h1
          style={order(1)}
          className="landing-in mt-8 text-[42px] leading-none font-bold tracking-[-0.06em] md:mt-6 md:text-[64px]"
        >
          This page got erased
        </h1>
        <p
          style={order(2)}
          className="landing-in mt-4 max-w-110 text-lg leading-7 text-(--hint)"
        >
          Or it was never drawn. Check the address for a typo, or start again
          from here.
        </p>
        <div
          style={order(3)}
          className="landing-in mt-8 flex w-full flex-col gap-3 md:w-auto md:flex-row"
        >
          <Link
            href="/"
            className="landing-button justify-center bg-(--ink) text-(--paper)"
          >
            Go to the home page
          </Link>
          <StartButton className="justify-center border-3 border-(--ink)" />
        </div>
      </main>
    </div>
  );
}
