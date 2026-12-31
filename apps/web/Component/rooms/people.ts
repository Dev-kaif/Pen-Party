import { WS_URL } from "../Config";

/** Longer than this nobody should wait to delete something. */
const TIMEOUT_MS = 4000;

/**
 * The names of the others who have a canvas of one's own open right now, or
 * null if that could not be found out. Only the live server knows.
 */
export function peopleInside(roomId: number) {
  return new Promise<string[] | null>((resolve) => {
    if (!WS_URL) return resolve(null);
    let socket: WebSocket;
    try {
      socket = new WebSocket(WS_URL);
    } catch {
      return resolve(null);
    }
    let finished = false;
    const finish = (names: string[] | null) => {
      finished = true;
      clearTimeout(timer);
      resolve(names);
      // One that is still connecting is closed once it is open.
      if (socket.readyState === WebSocket.OPEN) socket.close(1000);
    };
    const timer = setTimeout(() => finish(null), TIMEOUT_MS);
    socket.addEventListener("open", () => {
      // Too late: the answer was given up on.
      if (finished) return socket.close(1000);
      socket.send(JSON.stringify({ type: "room:people", roomId }));
    });
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(String(data)) as {
        type?: string;
        roomId?: number;
        names?: string[];
      };
      if (message.type === "room:people" && message.roomId === roomId)
        finish(message.names ?? null);
    });
    socket.addEventListener("close", () => finish(null));
  });
}

/** What to tell an owner about them, if anything. */
export function whoIsInside(names: string[] | null) {
  if (!names) return "Could not check whether anyone is in it right now.";
  if (!names.length) return null;
  const shown = names.slice(0, names.length > 3 ? 2 : 3);
  const rest = names.length - shown.length;
  const list = new Intl.ListFormat("en").format(
    rest ? [...shown, `${rest} others`] : shown,
  );
  return names.length === 1
    ? `${list} is in this canvas right now.`
    : `${names.length} people are in this canvas right now: ${list}.`;
}
