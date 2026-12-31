"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Logo } from "../Logo";
import { landingTheme } from "../landing/fonts";
import { order } from "../landing/order";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import { AuthPhoneScene, AuthScene } from "./AuthScene";

const NoteContext = createContext<(note: string) => void>(() => {});

/** What is in the card, and what the sticky note says about it. */
export function AuthShell({
  note,
  children,
}: {
  note: string;
  children: ReactNode;
}) {
  const setNote = useContext(NoteContext);
  useLayoutEffect(() => setNote(note), [note, setNote]);
  return children;
}

/** Lets the card grow or shrink to what is in it next. */
function useGlide() {
  const card = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      height.current = card.current!.offsetHeight;
    });
    observer.observe(card.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const [from, to] = [height.current, card.current!.offsetHeight];
    // Logging in and signing up share fields, which fold by themselves.
    if (!from || Math.abs(to - from) < 8) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    card.current!.animate(
      [
        { height: `${from}px`, overflow: "clip" },
        { height: `${to}px`, overflow: "clip" },
      ],
      { duration: 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
  });
  return card;
}

/**
 * The canvas around everything that has to do with an account. It stays while
 * the pages in it change, so that it is drawn only once.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  const [note, setNote] = useState("");
  const card = useGlide();
  return (
    <div className={`${landingTheme} auth-page`}>
      <Logo className="absolute top-5 left-5 z-10 md:top-[27px] md:left-8" />
      <ThemeSwitch className="absolute! top-4 right-5 z-10 h-11 w-19 border-3 md:top-5 md:right-8 md:h-12 md:w-22" />
      <AuthScene note={note} />
      <main className="auth-main flex min-h-dvh flex-col items-center md:justify-center">
        <AuthPhoneScene note={note} />
        <div className="w-full max-w-[520px] px-5">
          <div className="auth-card relative">
            <div
              ref={card}
              className="border-3 border-(--ink) bg-(--paper) px-[22px] pt-[calc(16px+8*var(--roomy))] pb-[calc(16px+10*var(--roomy))] md:px-9 md:pt-[calc(18px+14*var(--roomy))] md:pb-[calc(18px+13*var(--roomy))]"
            >
              <NoteContext value={setNote}>{children}</NoteContext>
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
