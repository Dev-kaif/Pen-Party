import type WebSocket from "ws";
import type { RawData } from "ws";
import type { RoomRole } from "@repo/db/access";
type QueuedMessage = { raw: RawData; bytes: number };
export type Connection = {
  socket: WebSocket;
  userId: number;
  displayName: string;
  rooms: Set<number>;
  roles: Map<number, RoomRole>;
  queue: QueuedMessage[];
  queuedBytes: number;
  processing: boolean;
  closingForBackpressure: boolean;
  closeCode?: number;
  closeReason?: string;
  /** Last relayed cursor or preview, keyed by message type and room. */
  lastEphemeralAt: Map<string, number>;
  /** Last cursor position per room, shown to people who join later. */
  /** Rooms that are being shown something this person is moving. */
  previewing: Set<number>;
  lastPresence: Map<number, Record<string, unknown>>;
};
export class RoomMembership {
  private members = new Map<number, Set<Connection>>();
  /** When the roles of a room were last read from the database. */
  readonly rolesCheckedAt = new Map<number, number>();
  join(connection: Connection, roomId: number) {
    connection.rooms.add(roomId);
    let group = this.members.get(roomId);
    if (!group) {
      group = new Set();
      this.members.set(roomId, group);
    }
    group.add(connection);
  }
  leave(connection: Connection, roomId: number) {
    connection.rooms.delete(roomId);
    connection.roles.delete(roomId);
    connection.lastPresence.delete(roomId);
    const group = this.members.get(roomId);
    group?.delete(connection);
    if (group?.size === 0) {
      this.members.delete(roomId);
      this.rolesCheckedAt.delete(roomId);
    }
  }
  hasUser(roomId: number, userId: number) {
    for (const member of this.room(roomId))
      if (member.userId === userId) return true;
    return false;
  }
  cachedRoles(roomId: number) {
    const roles = new Map<number, RoomRole>();
    for (const member of this.room(roomId)) {
      const role = member.roles.get(roomId);
      if (role) roles.set(member.userId, role);
    }
    return roles;
  }
  remove(connection: Connection) {
    for (const id of connection.rooms) this.leave(connection, id);
  }
  /** Everyone, once for each room they are in. */
  all() {
    return [...this.members].flatMap(([roomId, group]) =>
      [...group].map((connection) => ({ connection, roomId })),
    );
  }
  room(roomId: number) {
    return this.members.get(roomId) ?? new Set<Connection>();
  }
}
