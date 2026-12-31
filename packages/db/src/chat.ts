import {
  CHAT_PAGE_SIZE,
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
  const replyToId =
    about && !command && (await isSolution(input.roomId, about))
      ? about
      : undefined;
  const { count } = await client.chatMessage.createMany({
    data: { ...message, command, replyToId },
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
    select: { command: true, replyToId: true },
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

/** Whether a message is a solution people can ask about. */
async function isSolution(roomId: number, id: number) {
  const row = await client.chatMessage.findFirst({
    where: { id, roomId },
    select: { reply: true },
  });
  return (row?.reply as AiReply | null | undefined)?.kind === "solution";
}

/** Links a command to what it added. Only its sender can. */
export async function setChatResult(input: {
  roomId: number;
  userId: number;
  id: number;
  elementIds: string[];
}) {
  const { elementIds, ...where } = input;
  const { count } = await client.chatMessage.updateMany({
    where: {
      ...where,
      OR: [{ command: { not: null } }, { reply: { not: Prisma.AnyNull } }],
    },
    data: { elementIds },
  });
  return count > 0;
}

/** Remembers how far someone has read. It never goes back. */
export async function markChatRead(roomId: number, userId: number, id: number) {
  await client.roomMember.updateMany({
    where: { roomId, userId, chatReadId: { lt: id } },
    data: { chatReadId: id },
  });
}

/** The newest message, where the unread count of a new member starts. */
export async function newestChatId(roomId: number) {
  const newest = await client.chatMessage.findFirst({
    where: { roomId },
    orderBy: { id: "desc" },
    select: { id: true },
  });
  return newest?.id ?? 0;
}

export async function listChatMessages(
  roomId: number,
  userId: number,
  before?: number,
): Promise<ChatPage> {
  const [rows, member] = await Promise.all([
    client.chatMessage.findMany({
      where: { roomId, ...(before ? { id: { lt: before } } : {}) },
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
      id: { gt: member?.chatReadId ?? 0 },
    },
  });
  return {
    messages: rows.slice(0, CHAT_PAGE_SIZE).reverse().map(toMessage),
    hasMore: rows.length > CHAT_PAGE_SIZE,
    unread,
  };
}
