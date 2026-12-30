import { PrismaClient } from "./generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to initialize the database client");
}

const adapter = new PrismaPg({ connectionString });

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};
export const client = globalForPrisma.prisma ?? new PrismaClient({ adapter });
globalForPrisma.prisma = client;
export const disconnectDatabase = () => client.$disconnect();

export type RoomRole = "OWNER" | "EDITOR" | "VIEWER";
export type RoomVisibility = "PUBLIC" | "PRIVATE";

export async function roomRoleForUser(roomId: number, userId: number) {
  const membership = await client.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId } },
    select: { role: true },
  });
  return membership?.role ?? null;
}

/** Public rooms are joinable by signed-in users; private rooms require membership. */
export async function joinPublicRoom(roomId: number, userId: number) {
  return client.$transaction(async (tx) => {
    const rows = await tx.$queryRawUnsafe<
      Array<{ visibility: RoomVisibility }>
    >('SELECT "visibility" FROM "Room" WHERE "id" = $1 FOR SHARE', roomId);
    const room = rows[0];
    if (!room) return null;
    const existing = await tx.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
      select: { role: true },
    });
    if (existing) return existing.role;
    if (room.visibility !== "PUBLIC") return null;
    const membership = await tx.roomMember.create({
      data: { roomId, userId, role: "EDITOR" },
      select: { role: true },
    });
    return membership.role;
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
