import {
  WebSocketMessageSchema,
  type WebSocketMessage,
} from "@repo/common/schemas";
import { readChatCommand, type ChatRejection } from "@repo/common/chat";
import { FixedWindowLimiter } from "@repo/backend/config";
import {
  markChatRead,
  saveAiReply,
  saveChatMessage,
  setChatResult,
} from "@repo/db/chat";
import { client, roomRoleForUser, type RoomRole } from "@repo/db/access";
import {
  getCanvasSync,
  persistCanvasMutations,
  type CanvasMutation,
} from "@repo/db/canvas";
import type { Connection, RoomMembership } from "./rooms.js";
import { broadcast, denyAccess } from "./broadcast.js";
import type { RawData } from "ws";

type RawQueryTransaction = {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
};

function rawToString(raw: RawData) {
  if (typeof raw === "string") return raw;
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");
  return Buffer.from(raw).toString("utf8");
}

export function parseSocketMessage(raw: string) {
  try {
    return WebSocketMessageSchema.safeParse(JSON.parse(raw));
  } catch {
    return null;
  }
}

function connectedUserIds(
  memberships: RoomMembership,
  roomId: number,
  senderId: number,
) {
  return [
    ...new Set([
      senderId,
      ...[...memberships.room(roomId)].map((member) => member.userId),
    ]),
  ];
}

async function authorizedRoomRoles(
  roomId: number,
  userIds: number[],
  transaction: RawQueryTransaction,
) {
  const placeholders = userIds.map((_, index) => `$${index + 2}`).join(", ");
  const rows = await transaction.$queryRawUnsafe<
    Array<{ userId: number; role: RoomRole }>
  >(
    `SELECT "userId", "role" FROM "RoomMember" WHERE "roomId" = $1 AND "userId" IN (${placeholders}) FOR SHARE`,
    roomId,
    ...userIds,
  );
  return new Map(rows.map((row) => [row.userId, row.role]));
}

async function currentRoomRoles(roomId: number, userIds: number[]) {
  return client.$transaction((tx) => authorizedRoomRoles(roomId, userIds, tx));
}

function send(socket: Connection["socket"], payload: unknown) {
  if (socket.readyState === 1) socket.send(JSON.stringify(payload));
}

// Clients send at most every 50 ms. The lower limit here leaves room for
// network jitter, which would otherwise drop every other message.
const EPHEMERAL_INTERVAL_MS = 25;
const ROLE_CACHE_MS = 2000;

function throttleEphemeral(
  connection: Connection,
  type: string,
  roomId: number,
) {
  const key = `${type}:${roomId}`;
  const now = Date.now();
  if (now - (connection.lastEphemeralAt.get(key) ?? 0) < EPHEMERAL_INTERVAL_MS)
    return false;
  connection.lastEphemeralAt.set(key, now);
  return true;
}

/**
 * Roles for cursors and previews, re-read at most every two seconds. These
 * arrive many times a second per person and store nothing, so a locking
 * transaction for each would only slow down the actual edits.
 */
async function ephemeralRoles(
  memberships: RoomMembership,
  roomId: number,
  userIds: number[],
) {
  const checkedAt = memberships.rolesCheckedAt.get(roomId) ?? 0;
  if (Date.now() - checkedAt < ROLE_CACHE_MS)
    return memberships.cachedRoles(roomId);
  // Set first so messages arriving during the query do not repeat it.
  memberships.rolesCheckedAt.set(roomId, Date.now());
  try {
    return await currentRoomRoles(roomId, userIds);
  } catch (error) {
    memberships.rolesCheckedAt.delete(roomId);
    throw error;
  }
}

function presenceOf(connection: Connection, roomId: number) {
  return {
    type: "presence:update",
    roomId,
    presence: {
      active: false,
      ...connection.lastPresence.get(roomId),
      name: connection.displayName,
      color: cursorColor(connection.userId),
    },
    userId: connection.userId,
  };
}

/** Tells a room someone left, unless they still have it open elsewhere. */
export function announceLeave(
  connection: Connection,
  memberships: RoomMembership,
  roomId: number,
) {
  if (memberships.hasUser(roomId, connection.userId)) return;
  const roles = memberships.cachedRoles(roomId);
  broadcast(
    memberships,
    roomId,
    { type: "presence:leave", roomId, userId: connection.userId },
    roles,
    new Set(roles.keys()),
    connection.socket,
  );
}

async function announceJoin(
  connection: Connection,
  memberships: RoomMembership,
  roomId: number,
) {
  const userIds = connectedUserIds(memberships, roomId, connection.userId);
  const roles = await currentRoomRoles(roomId, userIds);
  if (!connection.rooms.has(roomId)) return;
  const present = new Set<number>([connection.userId]);
  for (const member of memberships.room(roomId)) {
    if (present.has(member.userId) || !roles.has(member.userId)) continue;
    present.add(member.userId);
    send(connection.socket, presenceOf(member, roomId));
  }
  broadcast(
    memberships,
    roomId,
    presenceOf(connection, roomId),
    roles,
    new Set(userIds),
    connection.socket,
    connection.userId,
  );
}

/** Far apart for people who joined one after the other, and never yellow. */
export function cursorColor(userId: number) {
  const hue = (80 + ((userId * 0.618034) % 1) * 315) % 360;
  return `hsl(${hue.toFixed(0)} 78% 62%)`;
}

/** Per person, however many tabs they have open. */
const chatLimiter = new FixedWindowLimiter(10, 10_000);

function rejectChat(
  connection: Connection,
  { roomId, clientId }: { roomId: number; clientId: string },
  reason: ChatRejection,
) {
  send(connection.socket, { type: "chat:rejected", roomId, clientId, reason });
}

async function handleChat(
  connection: Connection,
  memberships: RoomMembership,
  message: Extract<
    WebSocketMessage,
    { type: "chat:send" | "chat:reply" | "chat:result" | "chat:read" }
  >,
  activeUserIds: number[],
) {
  const { roomId } = message;
  const { userId } = connection;
  if (message.type === "chat:send" && !chatLimiter.consume(`${userId}`).allowed)
    return rejectChat(connection, message, "rate");
  const roles = await currentRoomRoles(roomId, activeUserIds);
  const role = roles.get(userId);
  if (!role) {
    denyAccess(memberships, connection, roomId);
    return;
  }
  connection.roles.set(roomId, role);
  if (message.type === "chat:read") {
    await markChatRead(roomId, userId, message.id);
    return;
  }
  const tell = (payload: unknown) =>
    broadcast(memberships, roomId, payload, roles, new Set(activeUserIds));
  if (message.type === "chat:result") {
    const { id, elementIds } = message;
    if (role === "VIEWER") return;
    if (await setChatResult({ roomId, userId, id, elementIds }))
      tell({ type: "chat:result", roomId, id, elementIds });
    return;
  }
  if (message.type === "chat:reply") {
    const { id, reply } = message;
    if (role === "VIEWER") return;
    const saved = await saveAiReply({ roomId, userId, id, reply });
    if (!saved) return;
    const payload = { type: "chat:message", roomId, message: saved.message };
    if (saved.isNew) tell(payload);
    else send(connection.socket, payload);
    return;
  }
  // Everyone may write, but the AI is for people who can edit.
  if (role === "VIEWER" && (message.about || readChatCommand(message.text)))
    return rejectChat(connection, message, "forbidden");
  const { clientId, text, at, about } = message;
  const saved = await saveChatMessage({
    roomId,
    userId,
    clientId,
    text,
    about,
  });
  if (!saved) return;
  const payload = { type: "chat:message", roomId, message: saved.message, at };
  // Sent again after a lost answer: the others have it already.
  if (saved.isNew) tell(payload);
  else send(connection.socket, payload);
}

export async function handleMessage(
  connection: Connection,
  memberships: RoomMembership,
  raw: RawData,
) {
  const result = parseSocketMessage(rawToString(raw));
  if (!result?.success) return;
  const message = result.data;

  if (message.type === "join_room") {
    const role = await roomRoleForUser(message.roomId, connection.userId);
    if (!role) {
      denyAccess(memberships, connection, message.roomId);
      return;
    }
    // The socket may have closed while the database was answering.
    if (connection.socket.readyState !== 1) return;
    memberships.join(connection, message.roomId);
    connection.roles.set(message.roomId, role);
    await announceJoin(connection, memberships, message.roomId);
    return;
  }
  if (message.type === "leave_room") {
    if (!connection.rooms.has(message.roomId)) return;
    memberships.leave(connection, message.roomId);
    announceLeave(connection, memberships, message.roomId);
    return;
  }
  if (!connection.rooms.has(message.roomId)) {
    if (message.type === "chat:send")
      rejectChat(connection, message, "not_in_room");
    else if (message.type === "canvas:batch")
      send(connection.socket, {
        type: "canvas:ack",
        roomId: message.roomId,
        error: "room_access_denied",
        operationIds: message.operations.map(({ operationId }) => ({
          operationId,
        })),
      });
    else if (
      message.type === "canvas:create" ||
      message.type === "canvas:update" ||
      message.type === "canvas:delete"
    )
      send(connection.socket, {
        type: "canvas:ack",
        roomId: message.roomId,
        error: "room_access_denied",
        operationIds: [{ operationId: message.operationId }],
      });
    return;
  }

  const activeUserIds = connectedUserIds(
    memberships,
    message.roomId,
    connection.userId,
  );

  if (message.type === "canvas:sync") {
    const roles = await currentRoomRoles(message.roomId, activeUserIds);
    const role = roles.get(connection.userId);
    if (!role) {
      denyAccess(memberships, connection, message.roomId);
      return;
    }
    connection.roles.set(message.roomId, role);
    const state = await getCanvasSync(message.roomId, message.afterRevision);
    if (state)
      send(connection.socket, {
        type: "canvas:sync",
        roomId: message.roomId,
        ...state,
      });
    return;
  }

  if (
    message.type === "canvas:preview" ||
    message.type === "presence:update" ||
    message.type === "chat:typing"
  ) {
    if (
      !throttleEphemeral(connection, message.type, message.roomId) &&
      !(
        (message.type === "chat:typing" && !message.typing) ||
        (message.type === "presence:update" &&
          message.presence.active === false) ||
        (message.type === "canvas:preview" && message.preview.active === false)
      )
    )
      return;
    const roles = await ephemeralRoles(
      memberships,
      message.roomId,
      activeUserIds,
    );
    const role = roles.get(connection.userId);
    if (!role) {
      denyAccess(memberships, connection, message.roomId);
      return;
    }
    connection.roles.set(message.roomId, role);
    if (message.type === "canvas:preview" && role === "VIEWER") return;
    if (message.type === "presence:update") {
      const { x, y, active } = message.presence;
      connection.lastPresence.set(
        message.roomId,
        active === false ? { active: false } : { x, y, active: true },
      );
    }
    const payload =
      message.type === "canvas:preview"
        ? {
            type: message.type,
            roomId: message.roomId,
            preview: message.preview,
            userId: connection.userId,
          }
        : message.type === "chat:typing"
          ? {
              type: message.type,
              roomId: message.roomId,
              typing: message.typing,
              name: connection.displayName,
              userId: connection.userId,
            }
          : {
              type: message.type,
              roomId: message.roomId,
              presence: {
                ...message.presence,
                active: message.presence.active !== false,
                name: connection.displayName,
                color: cursorColor(connection.userId),
              },
              userId: connection.userId,
            };
    broadcast(
      memberships,
      message.roomId,
      payload,
      roles,
      new Set(activeUserIds),
      connection.socket,
      connection.userId,
    );
    return;
  }

  if (
    message.type === "chat:send" ||
    message.type === "chat:reply" ||
    message.type === "chat:result" ||
    message.type === "chat:read"
  ) {
    await handleChat(connection, memberships, message, activeUserIds);
    return;
  }

  // Drawings from clients of before canvas operations existed.
  if (message.type === "chat") {
    const shape =
      message.message && typeof message.message === "object"
        ? (message.message as Record<string, unknown>)
        : null;
    const legacyMutation: CanvasMutation[] =
      shape &&
      typeof shape.id === "string" &&
      typeof shape.type === "string" &&
      !(
        shape.type === "image" &&
        typeof shape.src === "string" &&
        shape.src.startsWith("data:")
      )
        ? [{ kind: "update", operationId: "legacy-pending", element: shape }]
        : [];
    const persisted = await persistCanvasMutations({
      roomId: message.roomId,
      userId: connection.userId,
      activeUserIds,
      mutations: legacyMutation,
      legacyMessage: message.message,
    });
    if (!persisted.allowed) {
      if (!persisted.role) denyAccess(memberships, connection, message.roomId);
      return;
    }
    connection.roles.set(message.roomId, persisted.role!);
    broadcast(
      memberships,
      message.roomId,
      {
        type: "chat",
        message: message.message,
        roomId: message.roomId,
      },
      persisted.roles,
      new Set(activeUserIds),
      connection.socket,
    );
    return;
  }

  let mutations: CanvasMutation[];
  if (message.type === "canvas:create" || message.type === "canvas:update") {
    mutations = [
      {
        kind: message.type === "canvas:create" ? "create" : "update",
        operationId: message.operationId,
        element: message.element,
      },
    ];
  } else if (message.type === "canvas:delete") {
    mutations = [
      {
        kind: "delete",
        operationId: message.operationId,
        elementId: message.elementId,
      },
    ];
  } else {
    mutations = message.operations;
  }

  const persisted = await persistCanvasMutations({
    roomId: message.roomId,
    userId: connection.userId,
    activeUserIds,
    mutations,
    requireOwner: message.type === "canvas:batch" && message.clear === true,
    expectedRevision:
      message.type === "canvas:batch" ? message.expectedRevision : undefined,
  });
  if (!persisted.allowed) {
    if (!persisted.role) denyAccess(memberships, connection, message.roomId);
    send(connection.socket, {
      type: "canvas:ack",
      roomId: message.roomId,
      error: persisted.conflict ? "operation_conflict" : "operation_rejected",
      operationIds: mutations.map(({ operationId }) => ({ operationId })),
    });
    return;
  }

  connection.roles.set(message.roomId, persisted.role!);
  send(connection.socket, {
    type: "canvas:ack",
    roomId: message.roomId,
    operationIds: persisted.results,
    revision: persisted.revision,
  });
  if (persisted.operations.length === 0) return;
  if (message.type === "canvas:batch") {
    broadcast(
      memberships,
      message.roomId,
      {
        type: "canvas:batch",
        roomId: message.roomId,
        operations: persisted.operations,
      },
      persisted.roles,
      new Set(activeUserIds),
      connection.socket,
    );
  } else {
    const operation = persisted.operations[0]!;
    const eventType =
      operation.kind === "delete"
        ? "canvas:delete"
        : operation.kind === "create"
          ? "canvas:create"
          : "canvas:update";
    broadcast(
      memberships,
      message.roomId,
      {
        type: eventType,
        roomId: message.roomId,
        ...operation,
      },
      persisted.roles,
      new Set(activeUserIds),
      connection.socket,
    );
  }
}
