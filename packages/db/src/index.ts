import { randomInt } from "node:crypto";
import { PrismaClient } from "./generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to initialize the database client");
}

const adapter = new PrismaPg({
  connectionString,
  // Opening a connection to a database far away takes over a second.
  idleTimeoutMillis: 60_000,
  keepAlive: true,
});

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};
export const client =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    // A hosted database that fell asleep needs seconds to wake up. The usual
    // two are not enough, and whoever came first would get an error.
    transactionOptions: { maxWait: 10_000 },
  });
globalForPrisma.prisma = client;
export const disconnectDatabase = () => client.$disconnect();

export type RoomRole = "OWNER" | "EDITOR" | "VIEWER";

export async function roomRoleForUser(roomId: number, userId: number) {
  const membership = await client.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId } },
    select: { role: true },
  });
  return membership?.role ?? null;
}

/** Without I, L, O and U, as in `JoinCodeSchema`: they are easily misread. */
const JOIN_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A random code out of 32^8, about a trillion, so a repeat is not expected. */
export function createJoinCode() {
  return Array.from(
    { length: 8 },
    () => JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)],
  ).join("");
}

/** Makes the user a member of the room with this code, if there is one. */
export async function joinRoomWithCode(code: string, userId: number) {
  return client.$transaction(async (tx) => {
    // Locked, so that a code being replaced right now cannot be used anymore.
    const [room] = await tx.$queryRaw<
      Array<{ id: number; name: string; inviteRole: RoomRole }>
    >`SELECT room."id", room."name", invite."role"::text AS "inviteRole"
      FROM "RoomInvite" invite JOIN "Room" room ON room."id" = invite."roomId"
      WHERE invite."code" = ${code} FOR SHARE OF invite`;
    if (!room) return null;
    // Skipping duplicates covers people who are in already, and the same person
    // joining twice at once.
    // Messages from before they joined are there to read, but not as unread.
    const newest = await tx.chatMessage.findFirst({
      where: { roomId: room.id },
      orderBy: { id: "desc" },
      select: { id: true },
    });
    await tx.roomMember.createMany({
      data: {
        roomId: room.id,
        userId,
        role: room.inviteRole,
        chatReadId: newest?.id ?? 0,
      },
      skipDuplicates: true,
    });
    // The code for editing lifts a viewer. No code ever takes access away.
    if (room.inviteRole === "EDITOR")
      await tx.roomMember.updateMany({
        where: { roomId: room.id, userId, role: "VIEWER" },
        data: { role: "EDITOR" },
      });
    const { role } = await tx.roomMember.findUniqueOrThrow({
      where: { roomId_userId: { roomId: room.id, userId } },
      select: { role: true },
    });
    return { id: room.id, name: room.name, role };
  });
}

/** The current UTC day, and the moment the next one starts. */
const aiDay = (now = Date.now()) => {
  const length = 86_400_000;
  const start = Math.floor(now / length) * length;
  return { day: new Date(start), resetsAt: new Date(start + length) };
};

/**
 * Takes one AI request from the user's day in a single statement, so requests
 * sent at the same time cannot pass the limit. Returns null when none is left.
 */
export async function takeAiRequest(userId: number, limit: number) {
  const { day } = aiDay();
  const rows = await client.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "AiUsage" ("userId", "day", "count") VALUES (${userId}, ${day}::date, 1)
    ON CONFLICT ("userId", "day") DO UPDATE SET "count" = "AiUsage"."count" + 1
    WHERE "AiUsage"."count" < ${limit}
    RETURNING "count"`;
  return rows.length ? { day } : null;
}

/** Gives a request back when it produced nothing. */
export async function returnAiRequest(userId: number, day: Date) {
  await client.aiUsage.updateMany({
    where: { userId, day, count: { gt: 0 } },
    data: { count: { decrement: 1 } },
  });
}

export async function aiQuota(userId: number, limit: number) {
  const { day, resetsAt } = aiDay();
  const usage = await client.aiUsage.findUnique({
    where: { userId_day: { userId, day } },
  });
  return {
    limit,
    remaining: Math.max(0, limit - (usage?.count ?? 0)),
    resetsAt: resetsAt.toISOString(),
  };
}
