"use client";

import { useEffect, useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  exportSvg,
  usesDefaultFont,
  type CanvasElement,
} from "@repo/canvas-engine";
import { canvasFontFace, loadCanvasFont } from "../canvas Logic/font";
import { cn } from "@/lib/utils";
import {
  listActivity,
  listElements,
  type Activity,
  type RoomEntry,
} from "../rooms/api";
import { order } from "../landing/order";
import { useTheme } from "../theme/theme";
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
  const dark = useTheme() === "dark";
  // Kept for every canvas looked at, so going back to one shows it at once.
  const [loaded, setLoaded] = useState<
    Record<number, { elements: CanvasElement[]; fontFace: string }>
  >({});
  useEffect(() => {
    let current = true;
    const show = async (elements: CanvasElement[]) => {
      const fontFace = usesDefaultFont(elements) ? await canvasFontFace() : "";
      if (fontFace) await loadCanvasFont();
      if (current)
        setLoaded((all) => ({ ...all, [room.id]: { elements, fontFace } }));
    };
    listElements(room.id).then(show, () => show([]));
    return () => {
      current = false;
    };
  }, [room.id, room.editedAt]);

  const elements = loaded[room.id]?.elements;
  const fontFace = loaded[room.id]?.fontFace;
  const src = useMemo(() => {
    if (!elements?.length) return elements && "";
    try {
      return `data:image/svg+xml,${encodeURIComponent(
        exportSvg(elements, {
          background: dark ? "#111110" : "#ffffff",
          padding: 40,
          fontFace,
        }),
      )}`;
    } catch {
      // Something old on the canvas cannot be drawn. Show no picture.
      return "";
    }
  }, [elements, fontFace, dark]);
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
          key={room.id}
          src={src}
          alt={`Preview of ${room.name}`}
          className="dash-picture h-full w-full object-contain"
        />
      ) : (
        <p
          key={room.id}
          className="dash-picture dash-hand text-2xl text-(--hint)"
        >
          Nothing drawn yet
        </p>
      )}
    </div>
  );
}

function useActivity(room: RoomEntry) {
  const [lists, setLists] = useState<Record<number, Activity[]>>({});
  useEffect(() => {
    let current = true;
    const show = (list: Activity[]) =>
      current && setLists((all) => ({ ...all, [room.id]: list }));
    listActivity(room.id).then(show, () => show([]));
    return () => {
      current = false;
    };
  }, [room.id, room.editedAt]);
  return lists[room.id];
}

/** What the others changed lately. */
export function ActivityList({
  room,
  faces,
  limit,
}: {
  room: RoomEntry;
  faces?: boolean;
  limit: number;
}) {
  const activity = useActivity(room);
  if (!activity)
    return (
      <div
        aria-label="Loading changes"
        className={cn("flex flex-col", faces ? "gap-4" : "gap-1.5")}
      >
        <Skeleton className={cn("w-full", faces ? "h-[30px]" : "h-[25px]")} />
        <Skeleton className={cn("w-2/3", faces ? "h-[30px]" : "h-[25px]")} />
      </div>
    );
  if (!activity.length)
    return (
      <p key={room.id} className="dash-rise text-[17px] text-(--hint)">
        {room.members.length > 1
          ? "No changes from the others yet."
          : "Only you are here so far."}
      </p>
    );
  return (
    <ul
      key={room.id}
      className={cn("flex flex-col", faces ? "gap-4" : "gap-1.5")}
    >
      {activity.slice(0, limit).map((entry, i) => (
        <li
          key={`${entry.at}-${entry.userId}-${entry.verb}`}
          style={order(i)}
          className="dash-rise flex items-center gap-3 text-[17px]"
        >
          {faces && <Avatar name={entry.name} />}
          <span className="min-w-0 flex-1 truncate font-bold">
            {describe(entry)}
          </span>
          <span className="shrink-0 text-(--hint)">{timeAgo(entry.at)}</span>
        </li>
      ))}
    </ul>
  );
}
