import { createWebSocketServer } from "websocket/server";
import { start } from "./start.js";

/** The API and the WebSocket service on one port, for hosts that give one. */
start((server) => {
  const wss = createWebSocketServer({ server });
  return {
    close() {
      for (const socket of wss.clients)
        socket.close(1001, "Server shutting down");
      wss.close();
    },
  };
});
