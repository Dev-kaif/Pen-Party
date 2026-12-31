import { Router, type Router as ExpressRouter } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  client,
  createJoinCode,
  joinRoomWithCode,
  roomRoleForUser,
  type RoomRole,
} from "@repo/db/access";
import { FixedWindowLimiter } from "@repo/backend/config";
import { getCanvasSync } from "@repo/db/canvas";
import { listChatMessages, newestChatId } from "@repo/db/chat";
import { JoinCodeSchema, RoomSchema } from "@repo/common/schemas";
import { auth } from "../../middleware/auth.js";
import { AppError } from "../../errors.js";
import { DRAWING_WINDOW_MS, summarize } from "./activity.js";

const router: ExpressRouter = Router();
router.use(auth);

const MEMBERS: RoomRole[] = ["OWNER", "EDITOR", "VIEWER"];
/** What every member may know about a room. The codes are not part of it. */
const roomFields = { id: true, name: true, createdAt: true } as const;
/** What a code can give. */
const INVITE_ROLES = ["EDITOR", "VIEWER"] as const;

/** The room's codes, by what they give. */
async function inviteCodes(roomId: number) {
  const invites = await client.roomInvite.findMany({ where: { roomId } });
  return Object.fromEntries(invites.map(({ role, code }) => [role, code]));
}

function roomIdFrom(value: string) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new AppError(400, "Invalid room ID", "INVALID_ROOM_ID");
  return id;
}

async function requireRole(
  roomId: number,
  userId: number,
  allowed: RoomRole[],
) {
  const role = await roomRoleForUser(roomId, userId);
  if (!role) throw new AppError(404, "Room not found", "ROOM_NOT_FOUND");
  if (!allowed.includes(role))
    throw new AppError(
      403,
      "You do not have permission to access this room",
      "ROOM_FORBIDDEN",
    );
  return role;
}

router.post("/room", async (req, res, next) => {
  const input = RoomSchema.safeParse(req.body);
  if (!input.success) {
    res
      .status(400)
      .json({ message: "Incorrect Inputs", errors: input.error.flatten() });
    return;
  }
  try {
    const userId = req.user!.id;
    const room = await client.room.create({
      data: {
        adminId: userId,
        name: input.data.name,
        invites: {
          create: INVITE_ROLES.map((role) => ({
            role,
            code: createJoinCode(),
          })),
        },
        members: { create: { userId, role: "OWNER" } },
        canvas: { create: {} },
      },
      select: roomFields,
    });
    res.status(201).json({ room: { ...room, role: "OWNER" } });
  } catch (error) {
    next(error);
  }
});

router.get("/rooms", async (req, res, next) => {
  try {
    const memberships = await client.roomMember.findMany({
      where: { userId: req.user!.id },
      orderBy: { room: { createdAt: "desc" } },
      select: {
        role: true,
        room: {
          select: {
            ...roomFields,
            members: {
              orderBy: { createdAt: "asc" },
              // Names only. Email addresses stay private.
              select: { userId: true, user: { select: { name: true } } },
            },
            canvas: {
              select: {
                operations: {
                  orderBy: { revision: "desc" },
                  take: 1,
                  select: { createdAt: true },
                },
              },
            },
          },
        },
      },
    });
    const recent = await client.canvasOperation.findMany({
      where: {
        canvas: { roomId: { in: memberships.map(({ room }) => room.id) } },
        createdAt: { gt: new Date(Date.now() - DRAWING_WINDOW_MS) },
      },
      distinct: ["canvasId", "actorId"],
      select: { canvas: { select: { roomId: true } } },
    });
    const drawing = new Map<number, number>();
    for (const { canvas } of recent)
      drawing.set(canvas.roomId, (drawing.get(canvas.roomId) ?? 0) + 1);
    res.json({
      rooms: memberships.map(
        ({ role, room: { members, canvas, ...room } }) => ({
          ...room,
          role,
          members: members.map(({ userId, user }) => ({
            userId,
            name: user.name,
          })),
          editedAt: canvas?.operations[0]?.createdAt ?? room.createdAt,
          drawing: drawing.get(room.id) ?? 0,
        }),
      ),
    });
  } catch (error) {
    next(error);
  }
});

router.get("/room/:roomId/activity", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, MEMBERS);
    const operations = await client.canvasOperation.findMany({
      where: { canvas: { roomId } },
      orderBy: { revision: "desc" },
      take: 200,
      select: {
        actorId: true,
        actor: { select: { name: true } },
        kind: true,
        payload: true,
        createdAt: true,
      },
    });
    res.json({ activity: summarize(operations.reverse()) });
  } catch (error) {
    next(error);
  }
});

// Slows down guessing. A person needs a few attempts at most.
const joinLimiter = new FixedWindowLimiter(10, 60_000);

router.post("/room/join", async (req, res, next) => {
  try {
    const attempt = joinLimiter.consume(String(req.user!.id));
    if (!attempt.allowed) {
      res.setHeader(
        "Retry-After",
        String(Math.ceil(attempt.retryAfterMs / 1000)),
      );
      throw new AppError(
        429,
        "Too many attempts. Wait a minute and try again.",
        "TOO_MANY_ATTEMPTS",
      );
    }
    const code = JoinCodeSchema.safeParse(req.body?.code);
    const room = code.success
      ? await joinRoomWithCode(code.data, req.user!.id)
      : null;
    if (!room)
      throw new AppError(
        404,
        "No room has this code. Check it, or ask for a new one.",
        "INVALID_CODE",
      );
    res.json({ room });
  } catch (error) {
    next(error);
  }
});

router.get("/room/:roomId/details", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    const role = await requireRole(roomId, req.user!.id, MEMBERS);
    const room = await client.room.findUniqueOrThrow({
      where: { id: roomId },
      select: roomFields,
    });
    res.json({ room: { ...room, role } });
  } catch (error) {
    next(error);
  }
});

router.patch("/room/:roomId", async (req, res, next) => {
  const input = RoomSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ message: "Use a name of 1 to 50 characters." });
    return;
  }
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, ["OWNER"]);
    const room = await client.room.update({
      where: { id: roomId },
      data: input.data,
      select: roomFields,
    });
    res.json({ room });
  } catch (error) {
    next(error);
  }
});

router.get("/room/:roomId/invite", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, ["OWNER", "EDITOR"]);
    res.json({ codes: await inviteCodes(roomId) });
  } catch (error) {
    next(error);
  }
});

/**
 * Replaces the code for one role, or both codes when none is given. The old
 * ones and their links stop working.
 */
router.post("/room/:roomId/invite/reset", async (req, res, next) => {
  const input = z
    .object({ role: z.enum(INVITE_ROLES).optional() })
    .safeParse(req.body ?? {});
  if (!input.success) {
    res.status(400).json({ message: "Invalid invite role" });
    return;
  }
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, ["OWNER"]);
    const roles = input.data.role ? [input.data.role] : INVITE_ROLES;
    await client.$transaction(
      roles.map((role) => {
        const code = createJoinCode();
        return client.roomInvite.upsert({
          where: { roomId_role: { roomId, role } },
          create: { roomId, role, code },
          update: { code },
        });
      }),
    );
    res.json({ codes: await inviteCodes(roomId) });
  } catch (error) {
    next(error);
  }
});

router.get("/room/:roomId/members", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, ["OWNER"]);
    const members = await client.roomMember.findMany({
      where: { roomId },
      orderBy: { createdAt: "asc" },
      select: { userId: true, role: true, user: { select: { name: true } } },
    });
    res.json({
      members: members.map(({ userId, role, user }) => ({
        userId,
        role,
        name: user.name,
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.get("/room/:roomId", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, MEMBERS);
    const messages = await client.chat.findMany({
      where: { roomId },
      orderBy: { id: "asc" },
      take: 2000,
      select: { id: true, message: true, roomId: true, userId: true },
    });
    res.json({ messages });
  } catch (error) {
    next(error);
  }
});

/** Chat messages, newest page first. `before` asks for the page above one. */
router.get("/room/:roomId/chat", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, MEMBERS);
    const before = z.coerce
      .number()
      .int()
      .positive()
      .max(2_147_483_647)
      .optional()
      .safeParse(req.query.before);
    if (!before.success)
      throw new AppError(400, "Invalid message ID", "INVALID_MESSAGE_ID");
    res.json(await listChatMessages(roomId, req.user!.id, before.data));
  } catch (error) {
    next(error);
  }
});

router.get("/room/:roomId/canvas", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, MEMBERS);
    const rawRevision = req.query.afterRevision;
    let afterRevision: number | undefined;
    if (rawRevision !== undefined) {
      if (typeof rawRevision !== "string" || !/^\d+$/.test(rawRevision))
        throw new AppError(400, "Invalid canvas revision", "INVALID_REVISION");
      afterRevision = Number(rawRevision);
      if (!Number.isSafeInteger(afterRevision))
        throw new AppError(400, "Invalid canvas revision", "INVALID_REVISION");
    }
    const canvas = await getCanvasSync(roomId, afterRevision);
    if (!canvas)
      throw new AppError(404, "Canvas not found", "CANVAS_NOT_FOUND");
    res.json(canvas);
  } catch (error) {
    next(error);
  }
});

router.delete("/room/delete/content/:roomId", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, ["OWNER"]);
    const response = await client.$transaction(async (tx) => {
      const [canvas] = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT "id" FROM "Canvas" WHERE "roomId" = ${roomId} FOR UPDATE
      `;
      const deletedChat = await tx.chat.deleteMany({ where: { roomId } });
      if (canvas) {
        await tx.canvasElement.deleteMany({ where: { canvasId: canvas.id } });
        await tx.canvasSnapshot.deleteMany({ where: { canvasId: canvas.id } });
        const updated = await tx.canvas.update({
          where: { id: canvas.id },
          data: { revision: { increment: 1 } },
          select: { revision: true },
        });
        await tx.canvasOperation.create({
          data: {
            operationId: `clear-${randomUUID()}`,
            canvasId: canvas.id,
            revision: updated.revision,
            actorId: req.user!.id,
            kind: "clear",
            payload: {},
          },
        });
      }
      return deletedChat;
    });
    res.json({ message: "Content deleted successfully.", response });
  } catch (error) {
    next(error);
  }
});

router.delete("/room/delete/:roomId", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, ["OWNER"]);
    const room = await client.room.findUnique({
      where: { id: roomId },
      select: roomFields,
    });
    if (!room) throw new AppError(404, "Room not found", "ROOM_NOT_FOUND");
    await client.$transaction([
      client.chat.deleteMany({ where: { roomId } }),
      client.room.delete({ where: { id: roomId } }),
    ]);
    res.json({
      message: `"${room.name}" was deleted.`,
      room,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/room/:roomId/members", async (req, res, next) => {
  const body = z
    .object({
      userId: z.number().int().positive(),
      role: z.enum(INVITE_ROLES),
    })
    .safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ message: "Invalid member details" });
    return;
  }
  try {
    const roomId = roomIdFrom(req.params.roomId);
    await requireRole(roomId, req.user!.id, ["OWNER"]);
    const existing = await client.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId: body.data.userId } },
      select: { role: true },
    });
    if (existing?.role === "OWNER")
      throw new AppError(
        400,
        "The room owner role cannot be changed",
        "OWNER_REQUIRED",
      );
    const member = await client.roomMember.upsert({
      where: { roomId_userId: { roomId, userId: body.data.userId } },
      create: {
        roomId,
        userId: body.data.userId,
        role: body.data.role,
        chatReadId: await newestChatId(roomId),
      },
      update: { role: body.data.role },
      select: { roomId: true, userId: true, role: true, createdAt: true },
    });
    res.json({ member });
  } catch (error) {
    next(error);
  }
});

router.delete("/room/:roomId/members/:userId", async (req, res, next) => {
  try {
    const roomId = roomIdFrom(req.params.roomId);
    const userId = roomIdFrom(req.params.userId);
    // Everyone can leave. Only the owner can remove someone else.
    await requireRole(
      roomId,
      req.user!.id,
      userId === req.user!.id ? MEMBERS : ["OWNER"],
    );
    const member = await client.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
      select: { role: true },
    });
    if (!member)
      throw new AppError(404, "Room member not found", "MEMBER_NOT_FOUND");
    if (member.role === "OWNER")
      throw new AppError(
        400,
        "The owner cannot leave a room. Delete it instead.",
        "OWNER_REQUIRED",
      );
    await client.roomMember.delete({
      where: { roomId_userId: { roomId, userId } },
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
