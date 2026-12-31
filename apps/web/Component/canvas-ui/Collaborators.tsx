"use client";

import { useEffect, useRef, useState } from "react";
import { Leaving } from "../Leaving";
import { ARROW_PATH } from "../canvas Logic/cursors";
import { onCanvasEvent } from "../canvas Logic/events";
import { QUICK_MS, bubbleClass } from "../chat/QuickMessage";

export type Collaborator = { userId: number; name: string; color: string };

export function useCollaborators(currentUserId: number | null) {
  const [people, setPeople] = useState<Collaborator[]>([]);
  useEffect(
    () =>
      onCanvasEvent("presence", ({ type, userId, presence }) => {
        if (!Number.isFinite(userId) || userId === currentUserId) return;
        setPeople((current) => {
          if (type === "presence:leave")
            return current.filter((person) => person.userId !== userId);
          const name = presence?.name ?? `User ${userId}`;
          const color = presence?.color ?? "#818cf8";
          const known = current.find((person) => person.userId === userId);
          // Cursor moves arrive constantly and must not re-render anything.
          if (known?.name === name && known.color === color) return current;
          return [
            ...current.filter((person) => person.userId !== userId),
            { userId, name, color },
          ].sort((a, b) => a.userId - b.userId);
        });
      }),
    [currentUserId],
  );
  return people;
}

/** A pointer covers two thirds of the way to its new place in this time. */
const EASE_MS = 38;

/** Other people's pointers, eased between updates and glued to the canvas while panning. */
export function CollaboratorCursors({ people }: { people: Collaborator[] }) {
  const nodes = useRef(new Map<number, HTMLDivElement>());
  /** Quick messages, by who wrote them. */
  const [said, setSaid] = useState<Record<number, string>>({});
  useEffect(() => {
    const cursors = new Map<
      number,
      { x: number; y: number; toX: number; toY: number }
    >();
    let camera = { zoom: 1, offsetX: 0, offsetY: 0 };
    let frame = 0;
    const speaking = new Map<number, ReturnType<typeof setTimeout>>();
    /** People whose pointer left while their message is still shown. */
    const away = new Set<number>();
    const hide = (userId: number) => {
      cursors.delete(userId);
      const node = nodes.current.get(userId);
      if (node) delete node.dataset.here;
    };
    const hush = (userId: number) => {
      clearTimeout(speaking.get(userId));
      speaking.delete(userId);
      setSaid(({ [userId]: _, ...rest }) => rest);
      if (away.delete(userId)) hide(userId);
    };
    let drawnAt = 0;
    const draw = (now: number) => {
      frame = 0;
      // By time and not by frame, so it is as smooth on faster screens.
      const passed = Math.min(50, now - drawnAt);
      const share = 1 - Math.exp(-passed / EASE_MS);
      drawnAt = now;
      let moving = false;
      for (const [userId, cursor] of cursors) {
        cursor.x += (cursor.toX - cursor.x) * share;
        cursor.y += (cursor.toY - cursor.y) * share;
        const distance = Math.hypot(
          cursor.toX - cursor.x,
          cursor.toY - cursor.y,
        );
        if (distance * camera.zoom > 0.3) moving = true;
        const node = nodes.current.get(userId);
        if (!node) continue;
        node.dataset.here = "";
        node.style.transform = `translate(${camera.offsetX + cursor.x * camera.zoom}px, ${camera.offsetY + cursor.y * camera.zoom}px)`;
      }
      if (moving) frame = requestAnimationFrame(draw);
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const stops = [
      onCanvasEvent("viewport", (viewport) => {
        camera = viewport;
        schedule();
      }),
      onCanvasEvent("presence", ({ type, userId, presence }) => {
        const { x, y, active } = presence ?? {};
        if (
          type === "presence:leave" ||
          active === false ||
          !Number.isFinite(x) ||
          !Number.isFinite(y)
        ) {
          if (type !== "presence:leave" && speaking.has(userId))
            away.add(userId);
          else hide(userId);
          return;
        }
        away.delete(userId);
        const cursor = cursors.get(userId);
        if (cursor) Object.assign(cursor, { toX: x, toY: y });
        else cursors.set(userId, { x: x!, y: y!, toX: x!, toY: y! });
        schedule();
      }),
      onCanvasEvent("chat", (event) => {
        if (event.type !== "chat:message" || !event.at) return;
        const { userId, text } = event.message;
        const { x, y } = event.at;
        clearTimeout(speaking.get(userId));
        speaking.set(
          userId,
          setTimeout(() => hush(userId), QUICK_MS),
        );
        // Without a pointer it is shown where it was written.
        if (!cursors.has(userId)) {
          cursors.set(userId, { x, y, toX: x, toY: y });
          away.add(userId);
        }
        setSaid((current) => ({ ...current, [userId]: text }));
        schedule();
      }),
    ];
    return () => {
      for (const timer of speaking.values()) clearTimeout(timer);
      stops.forEach((stop) => stop());
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      {people.map(({ userId, name, color }) => (
        <div
          key={userId}
          ref={(node) => {
            if (node) nodes.current.set(userId, node);
            else nodes.current.delete(userId);
          }}
          className="canvas-peer absolute left-0 top-0"
        >
          <svg aria-hidden width="18" height="20" viewBox="0 0 18 20">
            <path
              d={ARROW_PATH}
              fill={color}
              stroke="var(--paper)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <span
            style={{ backgroundColor: color }}
            className="ml-3 block w-max max-w-40 truncate px-1.5 py-0.5 text-[12px] font-bold text-(--on-mark)"
          >
            {name}
          </span>
          <Leaving>
            {said[userId] && (
              <span style={{ backgroundColor: color }} className={bubbleClass}>
                {said[userId]}
              </span>
            )}
          </Leaving>
        </div>
      ))}
    </div>
  );
}
