"use client";

import { useState, type PointerEvent } from "react";
import {
  Map as MapIcon,
  Maximize,
  Minus,
  Plus,
  Redo2,
  Undo2,
} from "lucide-react";
import type { Bounds } from "@repo/canvas-engine";
import type { CanvasControls } from "../canvas Logic";
import type { CanvasViewport } from "../canvas Logic/events";
import { IconButton } from "./controls";
import { useCanvasEvent, useViewport } from "./hooks";

const WIDTH = 200;
const HEIGHT = 120;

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
  const scale = Math.min((WIDTH - 12) / width, (HEIGHT - 12) / height);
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
      role="img"
      aria-label="Map of the drawing. Drag to move the view."
      className="block w-0 min-w-full cursor-pointer touch-none"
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
          rx="1"
          fill="#a1a1aa"
          opacity=".5"
        />
      ))}
      <rect
        {...rect(visible)}
        rx="2"
        fill="#818cf8"
        fillOpacity=".14"
        stroke="#818cf8"
        strokeWidth="1.5"
      />
    </svg>
  );
}

export function ViewControls({
  controls,
  readOnly,
  showHint,
  light,
  stylePanelHeight,
}: {
  controls: CanvasControls | null;
  readOnly: boolean;
  showHint: boolean;
  /** Whether the background is a light color. */
  light: boolean;
  stylePanelHeight: number;
}) {
  const viewport = useViewport();
  // Open unless closed by hand, except on phones, where it covers too much.
  const [mapChoice, setMapChoice] = useState<boolean | null>(null);
  const mapOpen = mapChoice ?? (viewport ? viewport.width >= 768 : false);
  // The style panel hangs down on the same side, starting at 68px. The map and
  // zoom bar need 178px at the bottom, plus the toolbar on narrower windows.
  const mapFits =
    !viewport ||
    68 + stylePanelHeight + 8 <=
      viewport.height - (viewport.width >= 1024 ? 178 : 238);
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  useCanvasEvent("history", setHistory);
  return (
    <>
      {!readOnly && (
        <div className="canvas-panel fixed bottom-[76px] left-4 z-20 flex rounded-xl p-1 lg:bottom-4">
          <IconButton
            label="Undo"
            shortcut="⌘Z"
            className="size-8"
            disabled={!history.canUndo}
            onClick={() => controls?.runCanvasCommand("undo")}
          >
            <Undo2 size={16} />
          </IconButton>
          <IconButton
            label="Redo"
            shortcut="⇧⌘Z"
            className="size-8"
            disabled={!history.canRedo}
            onClick={() => controls?.runCanvasCommand("redo")}
          >
            <Redo2 size={16} />
          </IconButton>
        </div>
      )}
      <div className="fixed bottom-[76px] right-4 z-20 flex flex-col gap-2 lg:bottom-4">
        {mapOpen && mapFits && viewport && (
          <div
            style={{ "--from": "bottom right" } as React.CSSProperties}
            className="canvas-panel canvas-pop overflow-hidden rounded-xl"
          >
            <Minimap
              viewport={viewport}
              onCenter={(x, y) => controls?.setViewportCenter(x, y)}
            />
          </div>
        )}
        <div className="canvas-panel flex items-center rounded-xl p-1">
          <IconButton
            label="Zoom out"
            shortcut="⌘−"
            className="size-8"
            onClick={() => controls?.zoomBy(1 / 1.2)}
          >
            <Minus size={16} />
          </IconButton>
          <IconButton
            label="Reset zoom"
            shortcut="⌘0"
            className="h-8 w-12 text-xs font-medium tabular-nums"
            onClick={() => controls?.resetZoom()}
          >
            {Math.round((viewport?.zoom ?? 1) * 100)}%
          </IconButton>
          <IconButton
            label="Zoom in"
            shortcut="⌘+"
            className="size-8"
            onClick={() => controls?.zoomBy(1.2)}
          >
            <Plus size={16} />
          </IconButton>
          <IconButton
            label="Fit drawing"
            shortcut="⇧1"
            className="size-8"
            onClick={() => controls?.zoomToFit()}
          >
            <Maximize size={15} />
          </IconButton>
          <IconButton
            label="Map"
            aria-pressed={mapOpen}
            className={mapOpen ? "size-8 text-indigo-300" : "size-8"}
            onClick={() => setMapChoice(!mapOpen)}
          >
            <MapIcon size={15} />
          </IconButton>
        </div>
      </div>
      {viewport && !viewport.content && !readOnly && showHint && (
        <div className="pointer-events-none fixed inset-0 z-[5] flex flex-col items-center justify-center gap-1.5 px-6 text-center">
          <p
            className={`text-lg font-medium ${light ? "text-zinc-700" : "text-zinc-300"}`}
          >
            This canvas is empty
          </p>
          <p className="max-w-sm text-sm text-zinc-500">
            Pick a tool below and start drawing, or paste an image, text or SVG.
            Press ? to see every shortcut.
          </p>
        </div>
      )}
    </>
  );
}
