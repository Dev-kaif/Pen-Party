import type WebSocket from "ws";
import { websocketEnv } from "@repo/backend/env";
import { accessTokenExpiry, verifyAccessToken } from "@repo/backend/config";
export function authenticate(token: string | null) {
  if (!token) return null;
  try {
    const user = verifyAccessToken(token, websocketEnv().JWT_SECRET);
    return user && { userId: user.id, expiresAt: accessTokenExpiry(token) };
  } catch {
    return null;
  }
}
export function closeUnauthenticated(socket: WebSocket) {
  // Its own code, so clients log in again instead of reconnecting.
  socket.close(4401, "Authentication required");
}
