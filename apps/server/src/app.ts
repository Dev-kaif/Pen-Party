import express, { type Express } from "express";
import cors from "cors";
import { authFeatures, authHandler } from "@repo/auth";
import roomRoutes from "./modules/rooms/routes.js";
import accountRoutes from "./modules/account/routes.js";
import aiRoutes from "./modules/ai/routes.js";
import { errorHandler } from "./middleware/errors.js";
import { logger } from "@repo/backend/logger";
import { FixedWindowLimiter } from "@repo/backend/config";
import { authEnv } from "@repo/backend/env";

/** Wherever a password or a link can be guessed, or an email is sent. */
const AUTH_ATTEMPTS =
  /^\/api\/auth\/(sign-in|sign-up|change-password|verify-password|delete-user|request-password-reset|reset-password|send-verification-email|verify-email)(\/|$)/i;

/** Changes to an account. Some ask for the password, which could be guessed. */
const ACCOUNT = /^\/api\/account(\/|$)/i;

export function createApp(): Express {
  const origins = authEnv().CORS_ORIGINS;
  if (origins.includes("*"))
    throw new Error(
      "CORS_ORIGINS must list the web app's address. Login cookies do not work with *.",
    );
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    if (process.env.NODE_ENV === "production") {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains",
      );
    }
    next();
  });
  app.use(cors({ origin: origins, credentials: true }));
  const authLimiter = new FixedWindowLimiter(20, 60_000);
  app.use((req, res, next) => {
    const counts =
      AUTH_ATTEMPTS.test(req.path) ||
      (ACCOUNT.test(req.path) && req.method !== "GET");
    if (!counts) return next();
    const result = authLimiter.consume(req.ip ?? "unknown");
    if (!result.allowed) {
      res.setHeader(
        "Retry-After",
        String(Math.ceil(result.retryAfterMs / 1000)),
      );
      res.status(429).json({ message: "Too many authentication attempts" });
      return;
    }
    next();
  });
  app.use((req, res, next) => {
    const started = performance.now();
    res.on("finish", () =>
      logger.info("http request", {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - started),
      }),
    );
    next();
  });
  app.get("/api/ping", (_req, res) => {
    res.status(200).send("pong");
  });
  app.get("/api/auth-features", (_req, res) => {
    res.json(authFeatures);
  });
  // The limits on emails count by this, so only we may set it.
  app.use("/api/auth", (req, _res, next) => {
    req.headers["x-client-ip"] = req.ip ?? "";
    next();
  });
  // As text, whatever it is. Better Auth reads it from there, and on its own
  // would accept a body of any size from anyone.
  app.use(
    "/api/auth",
    express.text({
      // Logging out sends nothing, and has to stay that way.
      type: (req) => req.headers["content-length"] !== "0",
      limit: "64kb",
    }),
  );
  app.all("/api/auth/*splat", authHandler);
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", accountRoutes);
  app.use("/api", roomRoutes);
  app.use("/api", aiRoutes);
  app.use((_req, res) => {
    res.status(404).json({ message: "Not found" });
  });
  app.use(errorHandler);
  return app;
}
