import type { Bounds, CanvasElement } from "@repo/canvas-engine";
import type { MathDefinition } from "@repo/math-engine";
import type { ChatMessage, ChatRejection } from "@repo/common/chat";
import type { CanvasStyle, DrawingMode } from "./types";

export type CanvasViewport = {
  zoom: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  content: Bounds | null;
  /** Something is being drawn, by anyone, that is not on the canvas yet. */
  previewing: boolean;
  items: Bounds[];
};

export type SelectionInfo = {
  count: number;
  types: CanvasElement["type"][];
  grouped: boolean;
  /** Values shared by the whole selection; undefined where they differ. */
  style: Partial<CanvasStyle>;
  /** Set when exactly one plot is selected. */
  math: MathDefinition | null;
};

type RemotePresence = {
  type: "presence:update" | "presence:leave";
  userId: number;
  presence?: {
    x?: number;
    y?: number;
    active?: boolean;
    name?: string;
    color?: string;
  };
};

type ChatEvent =
  | {
      type: "chat:message";
      message: ChatMessage;
      /** Set for a message shown beside its sender's cursor. */
      at?: { x: number; y: number };
    }
  | { type: "chat:result"; id: number; elementIds: string[] }
  | { type: "chat:typing"; userId: number; name: string; typing: boolean }
  | { type: "chat:rejected"; clientId: string; reason: ChatRejection };

type CanvasEvents = {
  viewport: CanvasViewport;
  "tool-change": DrawingMode;
  selection: SelectionInfo;
  history: { canUndo: boolean; canRedo: boolean };
  "connection-status": {
    connection: "connected" | "reconnecting";
    pending: number;
  };
  presence: RemotePresence;
  chat: ChatEvent;
  /** The saved state has arrived, so this person is in the room. */
  synced: null;
  error: string;
  "simulation-time": { id: string; time: number; playing: boolean };
  /** A single plot was clicked, rather than dragged. */
  "plot-click": null;
  "context-menu": { x: number; y: number };
  "access-denied": { deleted: boolean };
};

export function emitCanvasEvent<K extends keyof CanvasEvents>(
  name: K,
  detail: CanvasEvents[K],
) {
  window.dispatchEvent(new CustomEvent(`canvas:${name}`, { detail }));
}

/** Subscribes to a canvas event and returns the unsubscribe function. */
export function onCanvasEvent<K extends keyof CanvasEvents>(
  name: K,
  handler: (detail: CanvasEvents[K]) => void,
) {
  const listener = (event: Event) =>
    handler((event as CustomEvent<CanvasEvents[K]>).detail);
  window.addEventListener(`canvas:${name}`, listener);
  return () => window.removeEventListener(`canvas:${name}`, listener);
}
