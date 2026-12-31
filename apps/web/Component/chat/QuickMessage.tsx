"use client";

import { Leaving } from "../Leaving";
import { useEffect, useRef, useState } from "react";
import { CHAT_MAX_LENGTH } from "@repo/common/chat";
import { useCanvasEvent } from "../canvas-ui/hooks";

type Place = { x: number; y: number };

/** How long a quick message stays beside the cursor. */
export const QUICK_MS = 5000;
export const bubbleClass =
  "canvas-pop ml-3 block w-max max-w-64 bg-(--mark) px-2 py-1 text-sm font-bold break-words whitespace-pre-wrap text-(--on-mark) line-clamp-5";

/** Where the mouse is, without rendering when it moves. */
export function usePointer() {
  const pointer = useRef<Place | null>(null);
  useEffect(() => {
    const move = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return pointer;
}

/** A small field at the cursor. */
export function QuickMessage({
  at,
  onSubmit,
  onClose,
}: {
  at: Place;
  /** Returns what is wrong, or null once the message is on its way. */
  onSubmit: (text: string) => string | null;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  return (
    <form
      style={{
        left: Math.max(8, Math.min(at.x + 12, window.innerWidth - 276)),
        top: Math.max(8, Math.min(at.y + 12, window.innerHeight - 96)),
      }}
      className="canvas-panel canvas-pop fixed z-40 w-[268px] p-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return onClose();
        const wrong = onSubmit(text.trim());
        if (wrong) setProblem(wrong);
        else onClose();
      }}
    >
      <input
        autoFocus
        aria-label="Quick message"
        placeholder="Say something, then Enter"
        maxLength={CHAT_MAX_LENGTH}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setProblem("");
        }}
        onBlur={() => !text.trim() && onClose()}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          onClose();
        }}
        className="h-9 w-full bg-transparent px-2 text-sm text-(--ink) outline-none placeholder:text-(--hint)"
      />
      {problem && (
        <p role="alert" className="px-2 pb-1 text-xs text-(--danger)">
          {problem}
        </p>
      )}
    </form>
  );
}

/** Your own quick message, as the others see it. */
export function OwnQuickMessage({
  userId,
  pointer,
}: {
  userId: number | null;
  pointer: React.RefObject<Place | null>;
}) {
  const [shown, setShown] = useState<{ id: number; text: string } | null>(null);
  const node = useRef<HTMLDivElement>(null);
  useCanvasEvent("chat", (event) => {
    if (event.type !== "chat:message" || !event.at) return;
    if (event.message.userId === userId)
      setShown({ id: event.message.id, text: event.message.text });
  });
  useEffect(() => {
    if (!shown) return;
    const place = () => {
      const { x, y } = pointer.current ?? {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };
      if (node.current)
        node.current.style.transform = `translate(${x}px, ${y + 18}px)`;
    };
    place();
    const timer = setTimeout(() => setShown(null), QUICK_MS);
    window.addEventListener("pointermove", place);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", place);
    };
  }, [shown, pointer]);
  return (
    <Leaving>
      {shown && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
        >
          <div ref={node} className="absolute top-0 left-0">
            <span className={bubbleClass}>{shown.text}</span>
          </div>
        </div>
      )}
    </Leaving>
  );
}
