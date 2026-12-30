"use client";

import { useEffect, useState } from "react";
import { checkSession, getUserId } from "../auth/session";
import { WS_URL } from "../Config";

/** Sent by the server when there is no session, or it has ended. */
const UNAUTHENTICATED = 4401;

/*
 * A connection that is still being made is never cut off here, only closed
 * once it is open. Firefox reports a cut off connection as an error, and can
 * make the next ones wait.
 */
const useSocket = () => {
  const [socket, setSocket] = useState<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let current: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let stableTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    const scheduleReconnect = () => {
      if (stopped) return;
      const delay = Math.min(30_000, 500 * 2 ** Math.min(attempt++, 6));
      retryTimer = setTimeout(connect, delay);
    };
    const connect = () => {
      if (stopped) return;
      // The session guard is already taking the person to the login page.
      if (!getUserId()) return;
      let next: WebSocket;
      try {
        if (!WS_URL) throw new Error("WebSocket URL is not configured");
        next = new WebSocket(WS_URL);
      } catch {
        setSocket(null);
        scheduleReconnect();
        return;
      }
      current = next;
      next.addEventListener("open", () => {
        if (stopped || current !== next) return next.close();
        stableTimer = setTimeout(() => {
          attempt = 0;
        }, 10_000);
        setSocket(next);
      });
      next.addEventListener("close", (event) => {
        if (stableTimer) clearTimeout(stableTimer);
        // This can arrive late, when a newer connection is already in use.
        if (stopped) return;
        if (current === next) {
          current = null;
          setSocket(null);
        }
        if (event.code === UNAUTHENTICATED) {
          // Signed out: the session guard takes over. Otherwise try again.
          void checkSession().then((signedIn) => {
            if (signedIn) scheduleReconnect();
          });
          return;
        }
        scheduleReconnect();
      });
    };
    // React mounts twice in development; the first time must not connect.
    retryTimer = setTimeout(connect);
    return () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (stableTimer) clearTimeout(stableTimer);
      // One that is still connecting closes itself in its open handler.
      if (current?.readyState === WebSocket.OPEN)
        current.close(1000, "Canvas unmounted");
    };
  }, []);

  return socket;
};

export default useSocket;
