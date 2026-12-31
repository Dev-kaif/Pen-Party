import type { Server } from "node:http";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { authEnv, websocketEnv } from "@repo/backend/env";
import { logger } from "@repo/backend/logger";
import { FixedWindowLimiter } from "@repo/backend/config";
import { closeUnauthenticated, keepSession, type Session } from "./auth.js";
import { sessionFromHeaders } from "@repo/auth";
import { RoomMembership, type Connection } from "./rooms.js";
import { announceLeave } from "./broadcast.js";
import { handleMessage, removeFormerMembers } from "./messages.js";

const HEARTBEAT_INTERVAL_MS = 30_000;
const MEMBERS_INTERVAL_MS = 10_000;
const MAX_PENDING_BYTES = 20 * 1024 * 1024;

function closeAfterQueue(connection: Connection, code: number, reason: string) {
  if (connection.closingForBackpressure) return;
  connection.closingForBackpressure = true;
  connection.closeCode = code;
  connection.closeReason = reason;
  if (
    !connection.processing &&
    connection.queue.length === 0 &&
    connection.socket.readyState === WebSocket.OPEN
  ) {
    connection.socket.close(code, reason);
  }
}

function rawByteLength(raw: RawData) {
  if (Buffer.isBuffer(raw)) return raw.byteLength;
  if (Array.isArray(raw))
    return raw.reduce((total, chunk) => total + chunk.byteLength, 0);
  return raw.byteLength;
}

const EPHEMERAL_TYPE =
  /"type"\s*:\s*"(?:presence:update|canvas:preview|chat:typing)"/;
const DURABLE_TYPE =
  /"type"\s*:\s*"(?:join_room|canvas:(?:sync|batch|create|update|delete))"/;

/** Cursors and live previews may be dropped freely; everything else may not. */
const looksEphemeral = (raw: RawData) => EPHEMERAL_TYPE.test(startOf(raw));
/** Joining, loading and saving. Chat messages have an answer of their own. */
const looksDurable = (raw: RawData) => DURABLE_TYPE.test(startOf(raw));

function startOf(raw: RawData) {
  const head = Array.isArray(raw) ? raw[0] : raw;
  if (!head) return "";
  return Buffer.isBuffer(head)
    ? head.toString("utf8", 0, 64)
    : Buffer.from(head).toString("utf8", 0, 64);
}

function enqueueMessage(
  connection: Connection,
  memberships: RoomMembership,
  raw: RawData,
) {
  if (connection.closingForBackpressure) return;
  const bytes = rawByteLength(raw);
  if (connection.queuedBytes + bytes > MAX_PENDING_BYTES) {
    // Drain this received frame and the existing queue, then request a resync.
    // At most one frame can take the queue over its configured byte ceiling.
    connection.closingForBackpressure = true;
    connection.closeCode = 1013;
    connection.closeReason = "Server busy; reconnect to sync";
  }
  connection.queue.push({ raw, bytes });
  connection.queuedBytes += bytes;
  if (connection.processing) return;
  connection.processing = true;

  void (async () => {
    while (connection.queue.length > 0) {
      if (connection.socket.readyState !== WebSocket.OPEN) {
        connection.queue.length = 0;
        connection.queuedBytes = 0;
        break;
      }
      const item = connection.queue.shift()!;
      connection.queuedBytes -= item.bytes;
      try {
        await handleMessage(connection, memberships, item.raw);
      } catch (error) {
        logger.error("WebSocket message handling failed", {
          userId: connection.userId,
          errorName: error instanceof Error ? error.name : "unknown",
        });
        // Nothing after this may be handled as if it had worked. Clients
        // connect again, and send what was not saved once more.
        if (looksDurable(item.raw)) connection.socket.close(1011, "Try again");
      }
    }
    connection.processing = false;
    if (connection.closingForBackpressure) {
      connection.socket.close(
        connection.closeCode ?? 1013,
        connection.closeReason ?? "Reconnect to sync",
      );
    }
  })();
}

export function createWebSocketServer(
  /** With a server, it uses the port of that one. */
  options: { port?: number; host?: string; server?: Server } = {},
) {
  const env = websocketEnv();
  const origins = authEnv().CORS_ORIGINS;
  const wss = new WebSocketServer({
    ...(options.server
      ? { server: options.server }
      : { host: options.host ?? env.HOST, port: options.port ?? env.PORT }),
    maxPayload: env.WS_MAX_PAYLOAD_BYTES,
    // Browsers send cookies along no matter which page connects, and say which
    // one it is. Other programs do not, but they have no cookies of anyone.
    verifyClient: ({ origin }: { origin?: string }) =>
      !origin || origins.includes(origin),
  });
  const memberships = new RoomMembership();
  const messageLimiter = new FixedWindowLimiter(
    env.WS_MESSAGE_RATE_LIMIT,
    env.WS_MESSAGE_RATE_WINDOW_MS,
  );
  // Counted separately: a busy cursor must never use up the budget for edits.
  const ephemeralLimiter = new FixedWindowLimiter(
    env.WS_MESSAGE_RATE_LIMIT,
    env.WS_MESSAGE_RATE_WINDOW_MS,
  );
  const alive = new WeakMap<WebSocket, boolean>();
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (alive.get(socket) === false) {
        socket.terminate();
        continue;
      }
      alive.set(socket, false);
      try {
        socket.ping();
      } catch {
        socket.terminate();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();
  const memberCheck = setInterval(
    () =>
      void removeFormerMembers(memberships).catch((error) =>
        logger.error("Member check failed", {
          errorName: error instanceof Error ? error.name : "unknown",
        }),
      ),
    MEMBERS_INTERVAL_MS,
  );
  memberCheck.unref();
  wss.on("close", () => {
    clearInterval(heartbeat);
    clearInterval(memberCheck);
  });
  wss.on("connection", async (socket, request) => {
    socket.on("error", (error) =>
      logger.warn("WebSocket connection error", { error: error.message }),
    );
    // Nothing is read until it is known who is asking.
    socket.pause();
    let session: Session | null;
    try {
      session = await sessionFromHeaders(request.headers);
    } catch (error) {
      logger.error("Session lookup failed", {
        errorName: error instanceof Error ? error.name : "unknown",
      });
      socket.close(1011, "Try again");
      socket.resume();
      return;
    }
    socket.resume();
    if (socket.readyState !== WebSocket.OPEN) return;
    if (!session) {
      closeUnauthenticated(socket);
      return;
    }
    const { userId } = session;
    // An open connection must not outlive the session that opened it.
    const stopChecking = keepSession(session, () =>
      closeUnauthenticated(socket),
    );
    const connection: Connection = {
      socket,
      userId,
      displayName: session.name,
      rooms: new Set(),
      roles: new Map(),
      queue: [],
      queuedBytes: 0,
      processing: false,
      closingForBackpressure: false,
      lastEphemeralAt: new Map(),
      previewing: new Set(),
      lastPresence: new Map(),
    };
    alive.set(socket, true);
    socket.on("pong", () => alive.set(socket, true));
    logger.info("WebSocket connected", { userId });
    socket.on("message", (raw) => {
      if (connection.closingForBackpressure) return;
      if (looksEphemeral(raw)) {
        if (ephemeralLimiter.consume(String(userId)).allowed)
          enqueueMessage(connection, memberships, raw);
        return;
      }
      if (!messageLimiter.consume(String(userId)).allowed) {
        closeAfterQueue(connection, 1008, "Message rate limit exceeded");
        return;
      }
      enqueueMessage(connection, memberships, raw);
    });
    socket.on("close", () => {
      stopChecking();
      connection.queue.length = 0;
      connection.queuedBytes = 0;
      const rooms = [...connection.rooms];
      memberships.remove(connection);
      for (const roomId of rooms)
        announceLeave(connection, memberships, roomId);
      logger.info("WebSocket disconnected", { userId });
    });
  });
  wss.on("listening", () => {
    const address = wss.address();
    logger.info("WebSocket server listening", {
      host: typeof address === "object" && address ? address.address : env.HOST,
      port: typeof address === "object" && address ? address.port : env.PORT,
    });
  });
  return wss;
}
