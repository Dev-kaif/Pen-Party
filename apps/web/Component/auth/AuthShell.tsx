import type { ReactNode } from "react";
import { Logo } from "../Logo";
import { landingTheme } from "../landing/fonts";
import { order } from "../landing/order";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import { AuthPhoneScene, AuthScene } from "./AuthScene";

/** The canvas around everything that has to do with an account. */
export function AuthShell({
  note,
  children,
}: {
  /** What the sticky note says. */
  note: string;
  children: ReactNode;
}) {
  return (
    <div className={`${landingTheme} auth-page`}>
      <Logo className="absolute top-5 left-5 z-10 md:top-[27px] md:left-8" />
      <ThemeSwitch className="absolute! top-4 right-5 z-10 h-11 w-19 border-3 md:top-5 md:right-8 md:h-12 md:w-22" />
      <AuthScene note={note} />
      <main className="auth-main flex min-h-dvh flex-col items-center md:justify-center">
        <AuthPhoneScene note={note} />
        <div className="w-full max-w-[520px] px-5">
          <div className="auth-card relative">
            <div className="border-3 border-(--ink) bg-(--paper) px-[22px] pt-[calc(16px+8*var(--roomy))] pb-[calc(16px+10*var(--roomy))] md:px-9 md:pt-[calc(18px+14*var(--roomy))] md:pb-[calc(18px+13*var(--roomy))]">
              {children}
            </div>
            {[
              "-top-[9px] -left-[9px]",
              "-top-[9px] -right-[9px]",
              "-bottom-[9px] -left-[9px]",
              "-right-[9px] -bottom-[9px]",
            ].map((corner, i) => (
              <span
                key={corner}
                aria-hidden
                style={order(i)}
                className={`auth-corner absolute size-[18px] border-3 border-(--ink) bg-(--mark) ${corner}`}
              />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
