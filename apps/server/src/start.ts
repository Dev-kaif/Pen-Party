import { createServer, type Server } from "node:http";
import { serverEnv } from "@repo/backend/env";
import { logger } from "@repo/backend/logger";
import { client, disconnectDatabase } from "@repo/db/client";
import { createApp } from "./app.js";

const env = serverEnv();

/** Starts the API. What `attach` adds shares its port, and is closed first. */
export function start(attach?: (server: Server) => { close: () => void }) {
  const server = createServer(createApp());
  const attached = attach?.(server);
  let closing = false;
  async function shutdown(signal: string) {
    if (closing) return;
    closing = true;
    logger.info("Shutdown requested", { signal });
    if (!server.listening) {
      await disconnectDatabase();
      process.exit(0);
    }
    attached?.close();
    server.close(async (error) => {
      if (error)
        logger.error("HTTP server close failed", { error: error.message });
      await disconnectDatabase();
      process.exit(error ? 1 : 0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  }
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
  void client
    .$connect()
    .then(() => {
      server.listen(env.PORT, env.HOST, () =>
        logger.info("HTTP server listening", {
          host: env.HOST,
          port: env.PORT,
        }),
      );
    })
    .catch((error) => {
      logger.error("Database connection failed", {
        errorName: error instanceof Error ? error.name : "unknown",
      });
      process.exit(1);
    });
}
