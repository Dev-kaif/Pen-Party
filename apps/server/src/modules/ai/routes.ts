import {
  Router,
  type NextFunction,
  type Request,
  type Response,
  type Router as ExpressRouter,
} from "express";
import multer from "multer";
import { FixedWindowLimiter } from "@repo/backend/config";
import { serverEnv } from "@repo/backend/env";
import {
  aiQuota,
  returnAiRequest,
  roomRoleForUser,
  takeAiRequest,
} from "@repo/db/access";
import { AIError, analyzeImage, generateVector, type AIImage } from "@repo/ai";
import { logger } from "@repo/backend/logger";
import { auth } from "../../middleware/auth.js";
import { AppError } from "../../errors.js";
import { completeAI, log } from "./providers.js";

const router: ExpressRouter = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 5, parts: 6 },
});
const env = serverEnv();
const limiter = new FixedWindowLimiter(
  env.AI_RATE_LIMIT,
  env.AI_RATE_WINDOW_MS,
);
const activeByUser = new Map<number, number>();
async function verifyRequiredRoomAccess(req: Request) {
  const id = Number(req.body?.roomId);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new AppError(400, "A valid room ID is required", "INVALID_ROOM_ID");
  const role = await roomRoleForUser(id, req.user!.id);
  if (!role) throw new AppError(404, "Room not found", "ROOM_NOT_FOUND");
}

function toAppError(error: unknown, fallback: string) {
  if (error instanceof AppError) return error;
  return error instanceof AIError
    ? new AppError(error.status, error.message, error.code)
    : new AppError(502, fallback, "AI_PROVIDER_ERROR");
}

/** Counts one AI request against today, and gives it back if it fails. */
async function withinDailyLimit<T>(
  req: Request,
  run: () => Promise<T>,
): Promise<T> {
  const userId = req.user!.id;
  const taken = await takeAiRequest(userId, env.AI_DAILY_LIMIT);
  if (!taken)
    throw new AppError(
      429,
      `You have used all ${env.AI_DAILY_LIMIT} AI requests for today. They reset at midnight UTC.`,
      "AI_DAILY_LIMIT",
    );
  try {
    return await run();
  } catch (error) {
    // Cancelling does not stop the provider from charging for the work.
    if (!(error instanceof AIError && error.code === "AI_CANCELLED"))
      await returnAiRequest(userId, taken.day).catch((problem) =>
        logger.error("AI request could not be returned", {
          errorName: problem instanceof Error ? problem.name : "unknown",
        }),
      );
    throw error;
  }
}

async function loggedVectorRequest(
  req: Request,
  res: Response,
  operation: "generate" | "improve",
  run: (
    signal: AbortSignal,
  ) => Promise<Awaited<ReturnType<typeof generateVector>>>,
) {
  const startedAt = Date.now();
  const rawRoomId = Number(req.body?.roomId);
  const fields = {
    operation,
    userId: req.user?.id,
    ...(Number.isSafeInteger(rawRoomId) && rawRoomId > 0
      ? { roomId: rawRoomId }
      : {}),
    hasScreenshot: Boolean(req.file),
  };
  logger.info("AI vector request started", fields);
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once("close", onClose);
  try {
    const content = await run(controller.signal);
    logger.info("AI vector request completed", {
      ...fields,
      resultKind: content.kind,
      elementCount:
        content.kind === "elements" ? content.elements.length : undefined,
      durationMs: Date.now() - startedAt,
    });
    return content;
  } catch (error) {
    const status = error instanceof AppError ? error.status : 502;
    const write = status >= 500 ? logger.error : logger.warn;
    write("AI vector request failed", {
      ...fields,
      durationMs: Date.now() - startedAt,
      status,
      errorName: error instanceof Error ? error.name : "unknown",
      ...(error instanceof AppError ? { errorCode: error.code } : {}),
    });
    throw error;
  } finally {
    res.off("close", onClose);
  }
}

router.use(auth);
router.get(
  "/ai/quota",
  asyncRoute(async (req, res) => {
    res.json(await aiQuota(req.user!.id, env.AI_DAILY_LIMIT));
  }),
);
router.use((req, res, next) => {
  const userId = req.user!.id;
  const rate = limiter.consume(String(userId));
  if (!rate.allowed) {
    res.setHeader("Retry-After", String(Math.ceil(rate.retryAfterMs / 1000)));
    res
      .status(429)
      .json({ message: "Too many AI requests at once. Wait a minute." });
    return;
  }
  const active = activeByUser.get(userId) ?? 0;
  if (active >= env.AI_MAX_CONCURRENT_PER_USER) {
    res
      .status(429)
      .json({ message: "Wait for your other AI requests to finish." });
    return;
  }
  activeByUser.set(userId, active + 1);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const count = (activeByUser.get(userId) ?? 1) - 1;
    if (count <= 0) activeByUser.delete(userId);
    else activeByUser.set(userId, count);
  };
  res.once("finish", release);
  res.once("close", release);
  next();
});

function validateImage(req: Request): AIImage {
  const file = req.file;
  if (!file) throw new AppError(400, "No image provided", "IMAGE_REQUIRED");
  const buffer = file.buffer;
  const png =
    buffer.length >= 8 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every(
      (byte, index) => buffer[index] === byte,
    );
  const jpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const webp =
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
  const detected = png
    ? "image/png"
    : jpeg
      ? "image/jpeg"
      : webp
        ? "image/webp"
        : null;
  if (!detected || file.mimetype !== detected)
    throw new AppError(
      415,
      "Only valid PNG, JPEG, or WebP images are supported",
      "UNSUPPORTED_IMAGE",
    );
  return { base64: buffer.toString("base64"), mimeType: detected };
}

async function verifyOptionalRoomAccess(req: Request) {
  const roomId = req.body?.roomId;
  if (roomId === undefined || roomId === "") return;
  const id = Number(roomId);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new AppError(400, "Invalid room ID", "INVALID_ROOM_ID");
  const role = await roomRoleForUser(id, req.user!.id);
  if (!role) throw new AppError(404, "Room not found", "ROOM_NOT_FOUND");
}

function asyncRoute(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

router.post(
  "/analyze/ai",
  upload.single("image"),
  asyncRoute(async (req, res) => {
    const image = validateImage(req);
    await verifyOptionalRoomAccess(req);
    try {
      const analysisResult = await withinDailyLimit(req, () =>
        analyzeImage(completeAI, image),
      );
      res.json({ analysisResult });
    } catch (error) {
      throw toAppError(error, "AI analysis is temporarily unavailable");
    }
  }),
);

router.post(
  "/generate/vector",
  upload.single("image"),
  asyncRoute(async (req, res) => {
    const content = await loggedVectorRequest(
      req,
      res,
      "generate",
      async (signal) => {
        const prompt =
          typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
        if (!prompt || prompt.length > 4000)
          throw new AppError(
            400,
            "Prompt must be 1 to 4000 characters",
            "INVALID_PROMPT",
          );
        await verifyRequiredRoomAccess(req);
        const image = req.file ? validateImage(req) : undefined;
        try {
          return await withinDailyLimit(req, () =>
            generateVector(completeAI, { prompt, image, signal, log }),
          );
        } catch (error) {
          throw toAppError(
            error,
            "AI vector generation is temporarily unavailable",
          );
        }
      },
    );
    res.json(content);
  }),
);

router.post(
  "/improve/vector",
  upload.single("image"),
  asyncRoute(async (req, res) => {
    const content = await loggedVectorRequest(
      req,
      res,
      "improve",
      async (signal) => {
        const prompt =
          typeof req.body?.prompt === "string"
            ? req.body.prompt.trim()
            : "Improve the selected canvas content while preserving its intent.";
        if (prompt.length > 4000)
          throw new AppError(
            400,
            "Prompt must not exceed 4000 characters",
            "INVALID_PROMPT",
          );
        await verifyRequiredRoomAccess(req);
        const rawContext = req.body?.context;
        if (typeof rawContext !== "string" || rawContext.length > 60_000)
          throw new AppError(
            400,
            "Selected element context is invalid or too large",
            "INVALID_CONTEXT",
          );
        let context: unknown;
        try {
          context = JSON.parse(rawContext);
        } catch {
          throw new AppError(
            400,
            "Selected element context is invalid",
            "INVALID_CONTEXT",
          );
        }
        if (
          !Array.isArray(context) ||
          context.length < 1 ||
          context.length > 50
        )
          throw new AppError(
            400,
            "Select between 1 and 50 elements to improve",
            "INVALID_CONTEXT",
          );
        const image = req.file ? validateImage(req) : undefined;
        try {
          return await withinDailyLimit(req, () =>
            generateVector(completeAI, {
              prompt,
              context: JSON.stringify(context),
              image,
              signal,
              log,
            }),
          );
        } catch (error) {
          throw toAppError(
            error,
            "AI vector improvement is temporarily unavailable",
          );
        }
      },
    );
    res.json(content);
  }),
);

export default router;
