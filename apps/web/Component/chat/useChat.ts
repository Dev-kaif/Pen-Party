"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AiReply, ChatMessage, ChatRejection } from "@repo/common/chat";
import type { CanvasControls } from "../canvas Logic";
import { useCanvasEvent } from "../canvas-ui/hooks";
import { listMessages } from "./api";

/** A message that is on its way, or did not make it. */
export type UnsentMessage = {
  clientId: string;
  text: string;
  at?: { x: number; y: number };
  /** The solution this asks the AI about. */
  about?: number;
  createdAt: string;
  failed: boolean;
  reason?: ChatRejection;
};

const ANSWER_TIMEOUT_MS = 8000;
const TYPING_EVERY_MS = 2000;
/** A little longer, so that someone who keeps typing does not flicker. */
const TYPING_LASTS_MS = 4500;

function merge(current: ChatMessage[], added: ChatMessage[]) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of added) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/**
 * The conversation on a canvas. Messages travel over the same connection as
 * the drawing, and are read back from the API after every reconnect.
 */
export function useChat(
  controls: CanvasControls | null,
  roomId: number | undefined,
  userId: number | null,
) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unsent, setUnsent] = useState<UnsentMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [unread, setUnread] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [typing, setTyping] = useState<Array<{ userId: number; name: string }>>(
    [],
  );
  const waiting = useRef(
    new Map<
      string,
      { done: (message: ChatMessage | null) => void; timer: number }
    >(),
  );
  const typingTimers = useRef(new Map<number, number>());
  const typingSentAt = useRef(0);
  const loadingOlder = useRef(false);
  const needsLoad = useRef(true);
  /** Results that were kept, until the server has them. */
  const results = useRef(new Map<number, string[]>());
  const newest = useRef(0);
  const readUpTo = useRef(0);

  useEffect(() => {
    const answers = waiting.current;
    const timers = typingTimers.current;
    return () => {
      for (const { timer } of answers.values()) clearTimeout(timer);
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, []);

  const stopTyping = (id: number) => {
    clearTimeout(typingTimers.current.get(id));
    typingTimers.current.delete(id);
    setTyping((current) =>
      current.some((person) => person.userId === id)
        ? current.filter((person) => person.userId !== id)
        : current,
    );
  };

  const settle = (clientId: string, message: ChatMessage | null) => {
    const item = waiting.current.get(clientId);
    if (!item) return;
    clearTimeout(item.timer);
    waiting.current.delete(clientId);
    item.done(message);
  };

  const fail = (clientId: string, reason?: ChatRejection) => {
    setUnsent((current) =>
      current.map((item) =>
        item.clientId === clientId ? { ...item, failed: true, reason } : item,
      ),
    );
    settle(clientId, null);
  };

  const receive = (added: ChatMessage[]) => {
    const own = new Map(
      added
        .filter((message) => message.userId === userId)
        .map((message) => [message.clientId, message]),
    );
    if (own.size)
      setUnsent((current) =>
        current.some(({ clientId }) => own.has(clientId))
          ? current.filter(({ clientId }) => !own.has(clientId))
          : current,
      );
    for (const [clientId, message] of own) settle(clientId, message);
    newest.current = Math.max(newest.current, added.at(-1)?.id ?? 0);
  };

  const load = async () => {
    if (!roomId) return;
    try {
      const page = await listMessages(roomId);
      const last = newest.current;
      receive(page.messages);
      // Too much was missed to join the two, so the older part loads again.
      const gap = page.hasMore && last < (page.messages[0]?.id ?? 0);
      setMessages((current) => merge(gap ? [] : current, page.messages));
      if (gap || !last) setHasMore(page.hasMore);
      setUnread(page.unread);
      setState("ready");
    } catch {
      // What is on the screen already stays there.
      setState((current) => (current === "ready" ? current : "failed"));
      needsLoad.current = true;
    }
  };

  const loadOlder = async () => {
    const first = messages[0];
    if (!roomId || !first || !hasMore || loadingOlder.current) return;
    loadingOlder.current = true;
    try {
      const page = await listMessages(roomId, first.id);
      setMessages((current) => merge(current, page.messages));
      setHasMore(page.hasMore);
    } catch {
      // Scrolling up again tries again.
    } finally {
      loadingOlder.current = false;
    }
  };

  useCanvasEvent("synced", () => {
    for (const [id, elementIds] of results.current)
      controls?.sendChat({ type: "chat:result", id, elementIds });
    if (!needsLoad.current) return;
    needsLoad.current = false;
    void load();
  });
  useCanvasEvent("connection-status", ({ connection }) => {
    if (connection === "connected") return;
    needsLoad.current = true;
    for (const clientId of [...waiting.current.keys()]) fail(clientId);
    for (const id of [...typingTimers.current.keys()]) stopTyping(id);
  });
  useCanvasEvent("presence", ({ type, userId: id }) => {
    if (type === "presence:leave") stopTyping(id);
  });
  useCanvasEvent("chat", (event) => {
    switch (event.type) {
      case "chat:message": {
        const { message } = event;
        // Kept results of others can be older than what is here already.
        const known = messages.some(({ id }) => id === message.id);
        receive([message]);
        setMessages((current) => merge(current, [message]));
        if (!message.reply) stopTyping(message.userId);
        if (!known && message.userId !== userId)
          setUnread((count) => count + 1);
        return;
      }
      case "chat:result":
        results.current.delete(event.id);
        setMessages((current) =>
          current.map((message) =>
            message.id === event.id
              ? { ...message, elementIds: event.elementIds }
              : message,
          ),
        );
        return;
      case "chat:rejected":
        fail(event.clientId, event.reason);
        return;
      case "chat:typing": {
        const { userId: id, name } = event;
        if (!event.typing) return stopTyping(id);
        clearTimeout(typingTimers.current.get(id));
        typingTimers.current.set(
          id,
          window.setTimeout(() => stopTyping(id), TYPING_LASTS_MS),
        );
        setTyping((current) =>
          current.some((person) => person.userId === id)
            ? current
            : [...current, { userId: id, name }],
        );
      }
    }
  });

  const sendTyping = (active: boolean) => {
    const now = Date.now();
    if (active && now - typingSentAt.current < TYPING_EVERY_MS) return;
    // Nothing to take back.
    if (!active && !typingSentAt.current) return;
    typingSentAt.current = active ? now : 0;
    controls?.sendChat({ type: "chat:typing", typing: active });
  };

  const deliver = (
    clientId: string,
    message: Record<string, unknown> & { type: string },
  ) =>
    new Promise<ChatMessage | null>((done) => {
      const timer = window.setTimeout(() => fail(clientId), ANSWER_TIMEOUT_MS);
      waiting.current.set(clientId, { done, timer });
      if (!controls?.sendChat(message)) fail(clientId);
    });

  /** Resolves with the saved message, or null when it did not arrive. */
  const send = (
    text: string,
    {
      at,
      about,
      clientId = crypto.randomUUID(),
    }: Partial<Pick<UnsentMessage, "at" | "about" | "clientId">> = {},
  ) => {
    sendTyping(false);
    setUnsent((current) => [
      ...current.filter((item) => item.clientId !== clientId),
      {
        clientId,
        text,
        at,
        about,
        createdAt: new Date().toISOString(),
        failed: false,
      },
    ]);
    return deliver(clientId, { type: "chat:send", clientId, text, at, about });
  };

  /** Posts what the AI answered to one of your messages, for everyone. */
  const sendReply = (id: number, reply: AiReply) =>
    deliver(`reply:${id}`, { type: "chat:reply", id, reply });

  const discard = (clientId: string) =>
    setUnsent((current) =>
      current.filter((item) => item.clientId !== clientId),
    );

  /** Links a command to what it added, for everyone. */
  const setResult = (id: number, elementIds: string[]) => {
    const kept = elementIds.slice(0, 500);
    results.current.set(id, kept);
    setMessages((current) =>
      current.map((message) =>
        message.id === id ? { ...message, elementIds: kept } : message,
      ),
    );
    controls?.sendChat({ type: "chat:result", id, elementIds: kept });
  };

  const markRead = useCallback(() => {
    setUnread(0);
    if (newest.current <= readUpTo.current) return;
    if (controls?.sendChat({ type: "chat:read", id: newest.current }))
      readUpTo.current = newest.current;
  }, [controls]);

  return {
    messages,
    unsent,
    hasMore,
    unread,
    state,
    typing,
    retryLoad: () => {
      setState("loading");
      void load();
    },
    loadOlder,
    send,
    sendReply,
    discard,
    sendTyping,
    setResult,
    markRead,
  };
}
export type Chat = ReturnType<typeof useChat>;
