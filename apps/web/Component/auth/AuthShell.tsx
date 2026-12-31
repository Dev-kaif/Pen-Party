import type { ReactNode } from "react";
import { Logo } from "../Logo";
import { landingTheme } from "../landing/fonts";
import { order } from "../landing/order";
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
      <AuthScene note={note} />
      <main className="flex min-h-dvh flex-col items-center pb-14 md:justify-center md:pt-24">
        <AuthPhoneScene note={note} />
        <div className="w-full max-w-[520px] px-5">
          <div className="auth-card relative md:top-[6px]">
            <div className="border-3 border-(--ink) bg-(--paper) px-[22px] pt-6 pb-[26px] md:px-9 md:pt-8 md:pb-[29px]">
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
