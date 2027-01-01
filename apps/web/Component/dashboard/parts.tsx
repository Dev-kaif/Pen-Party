"use client";

import { useMemo } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  exportSvg,
  Scene,
  usesDefaultFont,
  type CanvasElement,
} from "@repo/canvas-engine";
import { canvasFontFace, loadCanvasFont } from "../canvas Logic/font";
import { cn } from "@/lib/utils";
import { listActivity, listElements, type RoomEntry } from "../rooms/api";
import { useCanvasQuery } from "../rooms/queries";
import { order } from "../landing/order";
import { useTheme } from "../theme/theme";
import { describe, timeAgo } from "./format";
import { Sketching } from "@/Component/Loader";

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

const NOTHING: CanvasElement[] = [];
async function loadPreview(id: number) {
  const elements = await listElements(id);
  const fontFace = usesDefaultFont(elements) ? await canvasFontFace() : "";
  if (fontFace) await loadCanvasFont();
  return { elements, fontFace };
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
  const { data, isError } = useCanvasQuery(room, "preview", loadPreview);
  const elements = data?.elements ?? (isError ? NOTHING : undefined);
  const fontFace = data?.fontFace;
  const src = useMemo(() => {
    if (!elements?.length) return elements && "";
    try {
      // They come in the order they were saved. This puts them in layers.
      const scene = new Scene();
      for (const element of elements) scene.set(element);
      return `data:image/svg+xml,${encodeURIComponent(
        exportSvg(scene.all(), {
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
        <Sketching label="Loading the preview" className="max-h-28 w-36" />
      ) : src ? (
        // A data address of our own drawing. There is nothing to optimize.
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
  const { data, isError } = useCanvasQuery(room, "activity", listActivity);
  const activity = data ?? (isError ? [] : undefined);
  if (!activity)
    return (
      <div
        role="status"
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
