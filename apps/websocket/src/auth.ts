import type WebSocket from "ws";
import { sessionExpiry, type sessionFromHeaders } from "@repo/auth";

export type Session = NonNullable<
  Awaited<ReturnType<typeof sessionFromHeaders>>
>;

/** How soon someone who logged out elsewhere is noticed. */
const CHECK_INTERVAL_MS = 60_000;

/** Calls `onEnd` once the session has ended. Returns a function that stops. */
export function keepSession(session: Session, onEnd: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const schedule = (expiresAt: number) => {
    timer = setTimeout(
      check,
      Math.min(CHECK_INTERVAL_MS, Math.max(0, expiresAt - Date.now()) + 50),
    );
    timer.unref();
  };
  const check = async () => {
    // Using the app extends a session, so its end can have moved.
    const expiresAt = await sessionExpiry(session.id).catch(
      () => Date.now() + CHECK_INTERVAL_MS,
    );
    if (stopped) return;
    if (expiresAt) schedule(expiresAt);
    else onEnd();
  };
  schedule(session.expiresAt);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

export function closeUnauthenticated(socket: WebSocket) {
  // Its own code, so clients log in again instead of reconnecting.
  socket.close(4401, "Authentication required");
}
