import { emitCanvasEvent } from "./events";

type SocketMessage = Record<string, unknown> & { type?: string };

type PendingMessage = {
  message: SocketMessage;
  operationIds: Set<string>;
  sentOn: WebSocket | null;
};

function emitStatus(connection: "connected" | "reconnecting", pending: number) {
  emitCanvasEvent("connection-status", { connection, pending });
}

/** WebSocket lifecycle and durable operation retry live outside the canvas engine. */
export class CanvasCollaborationAdapter {
  private socket: WebSocket | null = null;
  private roomId: number | null = null;
  private revision = () => 0;
  /** The revision the running sync started from, one at a time. */
  private syncingFrom: number | null = null;
  private pending = new Map<string, PendingMessage>();
  private onMessage: (data: unknown, syncedFrom: number | null) => void;

  constructor(onMessage: (data: unknown, syncedFrom: number | null) => void) {
    this.onMessage = onMessage;
  }

  attach(socket: WebSocket | null) {
    if (this.socket === socket) return;
    this.syncingFrom = null;
    if (this.socket) {
      this.socket.removeEventListener("open", this.handleOpen);
      this.socket.removeEventListener("close", this.handleClose);
      this.socket.removeEventListener("message", this.handleMessage);
    }
    this.socket = socket;
    if (!socket) {
      emitStatus("reconnecting", this.pending.size);
      return;
    }
    socket.addEventListener("open", this.handleOpen);
    socket.addEventListener("close", this.handleClose);
    socket.addEventListener("message", this.handleMessage);
    if (socket.readyState === WebSocket.OPEN) this.handleOpen();
    else emitStatus("reconnecting", this.pending.size);
  }

  joinRoom(roomId: number, revision: () => number) {
    this.roomId = roomId;
    this.revision = revision;
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.sendControl({ type: "join_room", roomId });
    this.sync(roomId, revision());
    this.flush();
  }

  /** Returns false when one is already running, or there is no connection. */
  sync(roomId: number, afterRevision: number) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    if (this.syncingFrom !== null) return false;
    this.syncingFrom = afterRevision;
    this.sendControl({ type: "canvas:sync", roomId, afterRevision });
    return true;
  }

  get pendingCount() {
    return this.pending.size;
  }

  sendPersistent(message: SocketMessage) {
    const operations = Array.isArray(message.operations)
      ? message.operations
      : [message];
    const operationIds = new Set(
      operations
        .map((operation) =>
          operation && typeof operation === "object"
            ? (operation as Record<string, unknown>).operationId
            : undefined,
        )
        .filter((id): id is string => typeof id === "string"),
    );
    if (!operationIds.size) return false;
    if (this.pending.size >= 200) {
      emitCanvasEvent(
        "error",
        "Too many unsaved changes. Wait for the connection to recover.",
      );
      return false;
    }
    const key = [...operationIds][0]!;
    this.pending.set(key, { message, operationIds, sentOn: null });
    this.flush();
    emitStatus(
      this.socket?.readyState === WebSocket.OPEN ? "connected" : "reconnecting",
      this.pending.size,
    );
    return true;
  }

  sendEphemeral(message: SocketMessage) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.sendControl(message);
    return true;
  }

  acknowledge(operationIds: Array<{ operationId: string }>) {
    const acked = new Set(operationIds.map((item) => item.operationId));
    for (const [key, item] of this.pending) {
      for (const id of acked) item.operationIds.delete(id);
      if (!item.operationIds.size) this.pending.delete(key);
    }
    emitStatus(
      this.socket?.readyState === WebSocket.OPEN ? "connected" : "reconnecting",
      this.pending.size,
    );
  }

  reject(operationIds: string[]) {
    const rejected = new Set(operationIds);
    for (const [key, item] of this.pending)
      if ([...item.operationIds].some((id) => rejected.has(id)))
        this.pending.delete(key);
    emitStatus(
      this.socket?.readyState === WebSocket.OPEN ? "connected" : "reconnecting",
      this.pending.size,
    );
  }

  private sendControl(message: SocketMessage) {
    try {
      this.socket?.send(JSON.stringify(message));
    } catch {
      emitStatus("reconnecting", this.pending.size);
    }
  }

  private flush() {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    for (const item of this.pending.values()) {
      if (item.sentOn === this.socket) continue;
      try {
        item.sentOn = this.socket;
        this.socket.send(JSON.stringify(item.message));
      } catch {
        item.sentOn = null;
        break;
      }
    }
  }

  private handleOpen = () => {
    emitStatus("connected", this.pending.size);
    if (this.roomId !== null) {
      this.sendControl({ type: "join_room", roomId: this.roomId });
      this.sync(this.roomId, this.revision());
      this.flush();
    }
  };

  private handleClose = () => emitStatus("reconnecting", this.pending.size);

  private handleMessage = (event: MessageEvent) => {
    let data: unknown;
    try {
      data = JSON.parse(event.data as string);
    } catch {
      return; // Malformed frames never interrupt drawing.
    }
    const from = this.syncingFrom;
    if ((data as { type?: string } | null)?.type === "canvas:sync")
      this.syncingFrom = null;
    this.onMessage(data, from);
  };

  dispose() {
    this.attach(null);
    this.pending.clear();
  }
}
