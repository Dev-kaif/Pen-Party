import {
  CHAT_PAGE_SIZE,
  NOT_KEPT,
  readChatCommand,
  type AiReply,
  type ChatCommand,
  type ChatMessage,
  type ChatPage,
} from "@repo/common/chat";
import { client } from "./index.js";
import { Prisma } from "./generated/prisma/client.js";

const fields = {
  id: true,
  clientId: true,
  userId: true,
  text: true,
  command: true,
  elementIds: true,
  reply: true,
  replyToId: true,
  isPrivate: true,
  createdAt: true,
  user: { select: { name: true } },
} as const;

function toMessage({
  user,
  command,
  reply,
  createdAt,
  ...row
}: Prisma.ChatMessageGetPayload<{ select: typeof fields }>): ChatMessage {
  return {
    ...row,
    name: reply ? "AI" : user.name,
    reply: reply as AiReply | null,
    command: command as ChatCommand | null,
    createdAt: createdAt.toISOString(),
  };
}

/** Saves a message once, also when it is sent again after a lost answer. */
export async function saveChatMessage(input: {
  roomId: number;
  userId: number;
  clientId: string;
  text: string;
  /** The solution this asks the AI about. */
  about?: number;
}) {
  const { about, ...message } = input;
  const command = readChatCommand(input.text)?.command;
  const solution =
    about && !command
      ? await findSolution(input.roomId, input.userId, about)
      : null;
  const { count } = await client.chatMessage.createMany({
    data: {
      ...message,
      command,
      replyToId: solution?.id,
      isPrivate: !!command || !!solution?.isPrivate,
    },
    skipDuplicates: true,
  });
  const row = await client.chatMessage.findFirst({
    where: {
      userId: input.userId,
      clientId: input.clientId,
      roomId: input.roomId,
    },
    select: fields,
  });
  return row && { message: toMessage(row), isNew: count > 0 };
}

/**
 * Saves what the AI answered to a command or a question. Only the person who
 * asked can, and only once per message.
 */
export async function saveAiReply({
  roomId,
  userId,
  id,
  reply,
}: {
  roomId: number;
  userId: number;
  id: number;
  reply: AiReply;
}) {
  const asked = await client.chatMessage.findFirst({
    where: { id, roomId, userId, reply: { equals: Prisma.AnyNull } },
    select: { command: true, replyToId: true, isPrivate: true },
  });
  const fits =
    reply.kind === "solution"
      ? asked?.command === "solve"
      : reply.kind === "drawing"
        ? asked?.command === "draw" || asked?.command === "improve"
        : asked?.replyToId != null;
  if (!fits) return null;
  const clientId = `reply:${id}`;
  const { count } = await client.chatMessage.createMany({
    data: [
      {
        roomId,
        userId,
        clientId,
        text: "",
        reply: reply as Prisma.InputJsonObject,
        replyToId: id,
        isPrivate: asked!.isPrivate,
      },
    ],
    skipDuplicates: true,
  });
  const row = await client.chatMessage.findUniqueOrThrow({
    where: { userId_clientId: { userId, clientId } },
    select: fields,
  });
  return { message: toMessage(row), isNew: count > 0 };
}

/** What someone may read: everything but the private messages of others. */
const visibleTo = (userId: number) => ({
  OR: [{ isPrivate: false }, { userId }],
});

/** A solution that someone can see, and so can ask about. */
async function findSolution(roomId: number, userId: number, id: number) {
  const row = await client.chatMessage.findFirst({
    where: { id, roomId, ...visibleTo(userId) },
    select: { id: true, reply: true, isPrivate: true },
  });
  return (row?.reply as AiReply | null | undefined)?.kind === "solution"
    ? row
    : null;
}

/**
 * Links a command to what it added. Only its sender can. Keeping something
 * also shows the others what led to it: returns the messages that are new to
 * them, or null when nothing was saved.
 */
export async function setChatResult({
  roomId,
  userId,
  id,
  elementIds,
}: {
  roomId: number;
  userId: number;
  id: number;
  elementIds: string[];
}) {
  return client.$transaction(async (tx) => {
    const { count } = await tx.chatMessage.updateMany({
      where: {
        id,
        roomId,
        userId,
        OR: [{ command: { not: null } }, { reply: { not: Prisma.AnyNull } }],
      },
      data: { elementIds },
    });
    if (!count) return null;
    const { isPrivate, replyToId } = await tx.chatMessage.findUniqueOrThrow({
      where: { id },
      select: { isPrivate: true, replyToId: true },
    });
    const isKept = elementIds.length > 0 && !elementIds.includes(NOT_KEPT);
    if (!isPrivate || !isKept) return { isPrivate, shared: [] };
    // The command, its answer, and the questions about that with theirs.
    const thread = new Set([replyToId ?? id, id]);
    for (let size = 0; size < thread.size;) {
      size = thread.size;
      const replies = await tx.chatMessage.findMany({
        where: { replyToId: { in: [...thread] }, roomId, userId },
        select: { id: true },
      });
      for (const reply of replies) thread.add(reply.id);
    }
    const hidden = { id: { in: [...thread] }, roomId, userId, isPrivate: true };
    const rows = await tx.chatMessage.findMany({
      where: hidden,
      orderBy: { id: "asc" },
      select: fields,
    });
    await tx.chatMessage.updateMany({
      where: hidden,
      data: { isPrivate: false },
    });
    return {
      isPrivate: false,
      shared: rows.map((row) => toMessage({ ...row, isPrivate: false })),
    };
  });
}

/** Remembers how far someone has read. It never goes back. */
export async function markChatRead(roomId: number, userId: number, id: number) {
  await client.roomMember.updateMany({
    where: { roomId, userId, chatReadId: { lt: id } },
    data: { chatReadId: id },
  });
}

export async function listChatMessages(
  roomId: number,
  userId: number,
  before?: number,
): Promise<ChatPage> {
  const [rows, member] = await Promise.all([
    client.chatMessage.findMany({
      where: {
        roomId,
        ...visibleTo(userId),
        ...(before ? { id: { lt: before } } : {}),
      },
      orderBy: { id: "desc" },
      take: CHAT_PAGE_SIZE + 1,
      select: fields,
    }),
    client.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
      select: { chatReadId: true },
    }),
  ]);
  const unread = await client.chatMessage.count({
    where: {
      roomId,
      userId: { not: userId },
      isPrivate: false,
      id: { gt: member?.chatReadId ?? 0 },
    },
  });
  return {
    messages: rows.slice(0, CHAT_PAGE_SIZE).reverse().map(toMessage),
    hasMore: rows.length > CHAT_PAGE_SIZE,
    unread,
  };
}
