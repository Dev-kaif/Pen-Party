import WebSocket from "ws";
import { client, type RoomRole } from "@repo/db/access";
import type { Connection, RoomMembership } from "./rooms.js";

const MAX_BUFFERED_BYTES = 1024 * 1024;
/** Above this, cursors and previews wait until a slow connection caught up. */
const MAX_LIVE_BUFFERED_BYTES = 64 * 1024;

/** Tells a room someone left, unless they still have it open elsewhere. */
export function announceLeave(
  connection: Connection,
  memberships: RoomMembership,
  roomId: number,
) {
  const { userId } = connection;
  const wasPreviewing = connection.previewing.delete(roomId);
  const isHere = memberships.hasUser(roomId, userId);
  // After a lost connection nobody else would say that the drag has ended.
  if (isHere && !wasPreviewing) return;
  const roles = memberships.cachedRoles(roomId);
  broadcast(
    memberships,
    roomId,
    isHere
      ? {
          type: "canvas:preview",
          roomId,
          preview: { active: false, elements: [] },
          userId,
        }
      : { type: "presence:leave", roomId, userId },
    roles,
    new Set(roles.keys()),
    connection.socket,
  );
}

/** Takes someone who is no longer a member out of the room and tells everyone. */
export function denyAccess(
  memberships: RoomMembership,
  connection: Connection,
  roomId: number,
) {
  // Others are not told why, as that would say which rooms there are.
  const wasInside = connection.rooms.has(roomId);
  memberships.leave(connection, roomId);
  announceLeave(connection, memberships, roomId);
  void (wasInside ? whyDenied(roomId) : Promise.resolve(undefined)).then(
    (reason) => {
      if (connection.socket.readyState === WebSocket.OPEN)
        connection.socket.send(
          JSON.stringify({ type: "room:access-denied", roomId, reason }),
        );
    },
  );
}

async function whyDenied(roomId: number) {
  try {
    const room = await client.room.findUnique({
      where: { id: roomId },
      select: { id: true },
    });
    return room ? "removed" : "deleted";
  } catch {
    // They are out either way.
    return undefined;
  }
}

export function broadcast(
  memberships: RoomMembership,
  roomId: number,
  payload: unknown,
  roles: ReadonlyMap<number, RoomRole>,
  checkedUserIds: ReadonlySet<number>,
  except?: WebSocket,
  exceptUserId?: number,
  /** Whether it is about right now, and of no use to anyone later. */
  live = false,
) {
  const recipients = [];
  for (const member of memberships.room(roomId)) {
    // A socket can join while a message is awaiting its DB transaction.
    // It was not part of this snapshot, so leave it for the next event.
    if (!checkedUserIds.has(member.userId)) continue;
    const role = roles.get(member.userId);
    if (!role) {
      denyAccess(memberships, member, roomId);
      continue;
    }
    member.roles.set(roomId, role);
    if (
      member.socket === except ||
      member.userId === exceptUserId ||
      member.socket.readyState !== WebSocket.OPEN
    )
      continue;
    if (live && member.socket.bufferedAmount > MAX_LIVE_BUFFERED_BYTES)
      continue;
    if (member.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      memberships.leave(member, roomId);
      member.socket.close(1013, "Slow connection; reconnect to sync");
      continue;
    }
    recipients.push(member.socket);
  }
  if (recipients.length === 0) return;

  const data = JSON.stringify(payload);
  for (const socket of recipients) {
    try {
      socket.send(data, (error) => {
        if (error) socket.terminate();
      });
    } catch {
      socket.terminate();
    }
  }
}
