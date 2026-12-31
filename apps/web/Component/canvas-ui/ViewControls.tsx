"use client";

import { useState, type PointerEvent } from "react";
import { MessageSquare, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import type { Bounds } from "@repo/canvas-engine";
import { cn } from "@/lib/utils";
import type { CanvasControls } from "../canvas Logic";
import type { CanvasViewport } from "../canvas Logic/events";
import { IconButton } from "./controls";
import { useCanvasEvent } from "./hooks";

const WIDTH = 154;
const HEIGHT = 96;

function Minimap({
  viewport,
  onCenter,
}: {
  viewport: CanvasViewport;
  onCenter: (x: number, y: number) => void;
}) {
  const { zoom, offsetX, offsetY, content } = viewport;
  const visible: Bounds = {
    minX: -offsetX / zoom,
    minY: -offsetY / zoom,
    maxX: (viewport.width - offsetX) / zoom,
    maxY: (viewport.height - offsetY) / zoom,
  };
  // The map holds still while dragging on it; otherwise it would rescale under
  // the pointer and the view would run away.
  const [held, setHeld] = useState<Bounds | null>(null);
  const world = held ?? {
    minX: Math.min(content?.minX ?? visible.minX, visible.minX),
    minY: Math.min(content?.minY ?? visible.minY, visible.minY),
    maxX: Math.max(content?.maxX ?? visible.maxX, visible.maxX),
    maxY: Math.max(content?.maxY ?? visible.maxY, visible.maxY),
  };
  const width = Math.max(1, world.maxX - world.minX);
  const height = Math.max(1, world.maxY - world.minY);
  const scale = Math.min((WIDTH - 10) / width, (HEIGHT - 10) / height);
  const left = (WIDTH - width * scale) / 2;
  const top = (HEIGHT - height * scale) / 2;
  const rect = (bounds: Bounds) => ({
    x: left + (bounds.minX - world.minX) * scale,
    y: top + (bounds.minY - world.minY) * scale,
    width: Math.max(1.5, (bounds.maxX - bounds.minX) * scale),
    height: Math.max(1.5, (bounds.maxY - bounds.minY) * scale),
  });
  const center = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    const y = ((event.clientY - box.top) / box.height) * HEIGHT;
    onCenter(world.minX + (x - left) / scale, world.minY + (y - top) / scale);
  };
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label="Map of the drawing. Drag to move the view."
      className="m-1.5 block cursor-pointer touch-none bg-(--ink)/5"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setHeld(world);
        center(event);
      }}
      onPointerMove={(event) => {
        if (held) center(event);
      }}
      onPointerUp={() => setHeld(null)}
      onPointerCancel={() => setHeld(null)}
    >
      {viewport.items.map((bounds, index) => (
        <rect
          key={index}
          {...rect(bounds)}
          fill="none"
          stroke="var(--ink)"
          strokeWidth="1"
        />
      ))}
      {/* Only worth showing once part of the drawing is off screen. */}
      {content &&
        (content.minX < visible.minX ||
          content.minY < visible.minY ||
          content.maxX > visible.maxX ||
          content.maxY > visible.maxY) && (
          <rect
            {...rect(visible)}
            fill="var(--mark)"
            fillOpacity=".2"
            stroke="var(--ink)"
            strokeDasharray="3 2"
          />
        )}
    </svg>
  );
}

export function ViewControls({
  controls,
  readOnly,
  phone,
  viewport,
  mapOpen,
  chat,
}: {
  controls: CanvasControls | null;
  readOnly: boolean;
  phone: boolean;
  viewport: CanvasViewport | null;
  mapOpen: boolean;
  chat: { open: boolean; unread: number; onToggle: () => void };
}) {
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  useCanvasEvent("history", setHistory);
  const size = phone ? "size-11" : "size-9";
  const zoom = Math.round((viewport?.zoom ?? 1) * 100);
  return (
    <>
      <div
        className={cn(
          "canvas-from-bottom pointer-events-none fixed z-20 flex items-stretch *:pointer-events-auto",
          phone
            ? "inset-x-3 bottom-[92px] justify-between"
            : "bottom-3.5 left-3.5 gap-2.5",
        )}
      >
        {!readOnly && (
          <div className="canvas-panel flex gap-1 p-[3px]">
            <IconButton
              label="Undo"
              shortcut="⌘Z"
              className={size}
              disabled={!history.canUndo}
              onClick={() => controls?.runCanvasCommand("undo")}
            >
              <Undo2 size={18} />
            </IconButton>
            <IconButton
              label="Redo"
              shortcut="⇧⌘Z"
              className={size}
              disabled={!history.canRedo}
              onClick={() => controls?.runCanvasCommand("redo")}
            >
              <Redo2 size={18} />
            </IconButton>
          </div>
        )}
        <button
          type="button"
          id="chat-button"
          aria-expanded={chat.open}
          aria-label={chat.unread ? `Chat, ${chat.unread} unread` : "Chat"}
          onClick={chat.onToggle}
          className={cn(
            "canvas-panel canvas-press ml-auto flex p-[3px] text-sm font-bold",
            phone && "min-h-[54px] text-base",
          )}
        >
          <span
            className={cn(
              "flex items-center gap-2 px-2.5",
              chat.open && "bg-(--ink) text-(--panel)",
            )}
          >
            <MessageSquare size={18} aria-hidden />
            Chat
            {chat.unread > 0 && (
              <span
                key={chat.unread}
                className="canvas-badge min-w-6 bg-(--mark) px-1.5 text-center text-(--on-mark) tabular-nums"
              >
                {chat.unread > 99 ? "99+" : chat.unread}
              </span>
            )}
          </span>
        </button>
      </div>
      {/* Phones pinch to zoom, and have no room for a map. */}
      {!phone && (
        <div className="canvas-panel canvas-from-bottom fixed right-3.5 bottom-3.5 z-20 w-[170px]">
          {mapOpen && viewport && (
            // Only where there is room for it beside the tools.
            <div className="canvas-map max-[1159px]:hidden [@media(max-height:560px)]:hidden">
              <Minimap
                viewport={viewport}
                onCenter={(x, y) => controls?.setViewportCenter(x, y)}
              />
            </div>
          )}
          <div className="flex items-center justify-between p-[3px]">
            <IconButton
              label="Zoom out"
              shortcut="⌘−"
              className="size-9"
              onClick={() => controls?.zoomBy(1 / 1.2)}
            >
              <Minus size={16} />
            </IconButton>
            <IconButton
              label={`${zoom}%, reset zoom`}
              shortcut="⌘0"
              className="h-9 w-16 text-[13px] font-bold tabular-nums"
              onClick={() => controls?.resetZoom()}
            >
              {zoom}%
            </IconButton>
            <IconButton
              label="Zoom in"
              shortcut="⌘+"
              className="size-9"
              onClick={() => controls?.zoomBy(1.2)}
            >
              <Plus size={16} />
            </IconButton>
          </div>
        </div>
      )}
    </>
  );
}
