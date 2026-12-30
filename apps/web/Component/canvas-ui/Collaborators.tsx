"use client";

import { useEffect, useRef, useState } from "react";
import { onCanvasEvent } from "../canvas Logic/events";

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

/** Other people's pointers, eased between updates and glued to the canvas while panning. */
export function CollaboratorCursors({ people }: { people: Collaborator[] }) {
  const nodes = useRef(new Map<number, HTMLDivElement>());
  useEffect(() => {
    const cursors = new Map<
      number,
      { x: number; y: number; toX: number; toY: number }
    >();
    let camera = { zoom: 1, offsetX: 0, offsetY: 0 };
    let frame = 0;
    const draw = () => {
      frame = 0;
      let moving = false;
      for (const [userId, cursor] of cursors) {
        cursor.x += (cursor.toX - cursor.x) * 0.35;
        cursor.y += (cursor.toY - cursor.y) * 0.35;
        const distance = Math.hypot(
          cursor.toX - cursor.x,
          cursor.toY - cursor.y,
        );
        if (distance * camera.zoom > 0.3) moving = true;
        const node = nodes.current.get(userId);
        if (!node) continue;
        node.style.visibility = "visible";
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
          cursors.delete(userId);
          const node = nodes.current.get(userId);
          if (node) node.style.visibility = "hidden";
          return;
        }
        const cursor = cursors.get(userId);
        if (cursor) Object.assign(cursor, { toX: x, toY: y });
        else cursors.set(userId, { x: x!, y: y!, toX: x!, toY: y! });
        schedule();
      }),
    ];
    return () => {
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
          className="invisible absolute left-0 top-0"
        >
          <svg width="18" height="20" viewBox="0 0 18 20">
            <path
              d="M1 1l5.2 16 3-6.3L16 8.4 1 1Z"
              fill={color}
              stroke="#0d0d12"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <span
            style={{ backgroundColor: color }}
            className="ml-3 block w-max max-w-40 truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium text-black"
          >
            {name}
          </span>
        </div>
      ))}
    </div>
  );
}
