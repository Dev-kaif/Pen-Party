"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { exportSvg } from "@repo/canvas-engine";
import { cn } from "@/lib/utils";
import {
  listActivity,
  listElements,
  type Activity,
  type RoomEntry,
} from "../rooms/api";
import { describe, timeAgo } from "./format";

const initial = (name: string) => [...name.trim()][0]?.toUpperCase() ?? "?";

export function Avatar({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-[30px] shrink-0 items-center justify-center rounded-full bg-(--ink) text-sm font-bold text-(--paper)",
        className,
      )}
    >
      {initial(name)}
    </span>
  );
}

/** Up to three people, overlapping. */
export function Faces({ members }: { members: RoomEntry["members"] }) {
  return (
    <span
      className="flex shrink-0 pl-2"
      title={members.map(({ name }) => name).join(", ")}
    >
      {members.slice(0, 3).map(({ userId, name }) => (
        <Avatar key={userId} name={name} className="dash-face -ml-2" />
      ))}
    </span>
  );
}

/** A picture of what is on the canvas. */
export function Preview({
  room,
  className,
}: {
  room: RoomEntry;
  className?: string;
}) {
  const [picture, setPicture] = useState<{ id: number; src: string }>();
  useEffect(() => {
    let current = true;
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    let draw = () => {};
    listElements(room.id).then(
      (elements) => {
        draw = () => {
          let src = "";
          try {
            if (elements.length)
              src = `data:image/svg+xml,${encodeURIComponent(
                exportSvg(elements, {
                  background: dark.matches ? "#111110" : "#ffffff",
                  padding: 40,
                }),
              )}`;
          } catch {
            // Something old on the canvas cannot be drawn. Show no picture.
          }
          if (current) setPicture({ id: room.id, src });
        };
        draw();
        dark.addEventListener("change", draw);
      },
      () => current && setPicture({ id: room.id, src: "" }),
    );
    return () => {
      current = false;
      dark.removeEventListener("change", draw);
    };
  }, [room.id, room.editedAt]);

  const src = picture?.id === room.id ? picture.src : undefined;
  return (
    <div
      className={cn("flex items-center justify-center p-6", className)}
      aria-busy={src === undefined}
    >
      {src === undefined ? (
        <Skeleton className="h-full w-full" />
      ) : src ? (
        // A data address of our own drawing. There is nothing to optimize.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`Preview of ${room.name}`}
          className="dash-fade h-full w-full object-contain"
        />
      ) : (
        <p className="dash-hand text-2xl text-(--hint)">Nothing drawn yet</p>
      )}
    </div>
  );
}

export function useActivity(room: RoomEntry) {
  const [result, setResult] = useState<{ id: number; list: Activity[] }>();
  useEffect(() => {
    let current = true;
    listActivity(room.id).then(
      (list) => current && setResult({ id: room.id, list }),
      () => current && setResult({ id: room.id, list: [] }),
    );
    return () => {
      current = false;
    };
  }, [room.id, room.editedAt]);
  return result?.id === room.id ? result.list : undefined;
}

export function ActivityList({
  room,
  ownId,
  faces,
  limit,
}: {
  room: RoomEntry;
  ownId: number | null;
  faces?: boolean;
  limit: number;
}) {
  const activity = useActivity(room);
  if (!activity)
    return (
      <div aria-label="Loading changes" className="flex flex-col gap-4">
        <Skeleton className="h-[30px] w-full" />
        <Skeleton className="h-[30px] w-2/3" />
      </div>
    );
  if (!activity.length)
    return <p className="text-[17px] text-(--hint)">No changes yet.</p>;
  return (
    <ul className={cn("flex flex-col", faces ? "gap-4" : "gap-1.5")}>
      {activity.slice(0, limit).map((entry) => (
        <li
          key={`${entry.at}-${entry.userId}-${entry.verb}`}
          className="dash-fade flex items-center gap-3 text-[17px]"
        >
          {faces && <Avatar name={entry.name} />}
          <span className="min-w-0 flex-1 truncate font-bold">
            {describe(entry, ownId)}
          </span>
          <span className="shrink-0 text-(--hint)">{timeAgo(entry.at)}</span>
        </li>
      ))}
    </ul>
  );
}
