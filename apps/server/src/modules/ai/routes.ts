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
import {
  AIError,
  answerFollowUp,
  editProblem,
  generateVector,
  readContext,
  solve,
  type AIImage,
} from "@repo/ai";
import { FollowUpSchema, MAX_ID } from "@repo/common/schemas";
import { logger } from "@repo/backend/logger";
import { auth } from "../../middleware/auth.js";
import { AppError } from "../../errors.js";
import { completeAI, log } from "./providers.js";

const router: ExpressRouter = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    fieldSize: 2 * 1024 * 1024,
    files: 1,
    fields: 5,
    parts: 6,
  },
});
/** As it is sent. What the AI reads of it is much shorter. */
const MAX_CONTEXT_LENGTH = 1_500_000;
const env = serverEnv();
const limiter = new FixedWindowLimiter(
  env.AI_RATE_LIMIT,
  env.AI_RATE_WINDOW_MS,
);
const activeByUser = new Map<number, number>();
/**
 * Failed requests are given back, but the provider still charges for answers
 * that turn out to be unusable. Without an end to it, asking for something
 * that always fails would be free.
 */
const refunds = new FixedWindowLimiter(5, 24 * 60 * 60_000);
/** Nothing was answered, so nothing was charged. */
const UNANSWERED = new Set(["AI_PROVIDER_LIMIT", "AI_MODEL_NO_VISION"]);

function isRefundable(userId: number, error: unknown) {
  if (!(error instanceof AIError) || UNANSWERED.has(error.code)) return true;
  // Cancelling does not stop the provider from charging for the work.
  if (error.code === "AI_CANCELLED") return false;
  return refunds.consume(String(userId)).allowed;
}

/** Ends once the person is gone, so that no answer is made for nobody. */
function untilGone(res: Response) {
  const controller = new AbortController();
  res.once("close", () => {
    if (!res.writableEnded) controller.abort();
  });
  return controller.signal;
}
async function verifyEditor(req: Request) {
  const id = Number(req.body?.roomId);
  if (!Number.isSafeInteger(id) || id < 1 || id > MAX_ID)
    throw new AppError(400, "A valid room ID is required", "INVALID_ROOM_ID");
  const role = await roomRoleForUser(id, req.user!.id);
  if (!role) throw new AppError(404, "Room not found", "ROOM_NOT_FOUND");
  if (role === "VIEWER")
    throw new AppError(
      403,
      "You can only view this canvas, so AI commands are off.",
      "ROOM_FORBIDDEN",
    );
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
    if (isRefundable(userId, error))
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
  try {
    const content = await run(untilGone(res));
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

function asyncRoute(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

router.post(
  "/analyze/ai",
  upload.single("image"),
  asyncRoute(async (req, res) => {
    const question =
      typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (question.length > 4000)
      throw new AppError(
        400,
        "The question can have up to 4000 characters",
        "INVALID_PROMPT",
      );
    // A typed question can do without a picture.
    const image = req.file || !question ? validateImage(req) : undefined;
    const signal = untilGone(res);
    await verifyEditor(req);
    try {
      const problems = await withinDailyLimit(req, () =>
        solve(completeAI, { image, question, signal }),
      );
      res.json({ problems });
    } catch (error) {
      throw toAppError(error, "AI analysis is temporarily unavailable");
    }
  }),
);

router.post(
  "/ask/ai",
  asyncRoute(async (req, res) => {
    const followUp = FollowUpSchema.safeParse(req.body);
    if (!followUp.success)
      throw new AppError(
        400,
        "Ask a question about a solution, with up to 1000 characters",
        "INVALID_PROMPT",
      );
    const signal = untilGone(res);
    await verifyEditor(req);
    try {
      const reply = await withinDailyLimit(req, () =>
        answerFollowUp(completeAI, followUp.data, signal),
      );
      res.json({ reply });
    } catch (error) {
      throw toAppError(error, "AI answers are temporarily unavailable");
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
        await verifyEditor(req);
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
        await verifyEditor(req);
        const rawContext = req.body?.context;
        if (
          typeof rawContext !== "string" ||
          rawContext.length > MAX_CONTEXT_LENGTH
        )
          throw new AppError(
            400,
            "Selected element context is invalid or too large",
            "INVALID_CONTEXT",
          );
        let problem: string | null;
        try {
          const selected = readContext(rawContext);
          problem = selected.length
            ? editProblem(selected)
            : "Select what to improve first.";
        } catch {
          throw new AppError(
            400,
            "Selected element context is invalid",
            "INVALID_CONTEXT",
          );
        }
        if (problem) throw new AppError(400, problem, "INVALID_CONTEXT");
        const image = req.file ? validateImage(req) : undefined;
        try {
          return await withinDailyLimit(req, () =>
            generateVector(completeAI, {
              prompt,
              context: rawContext,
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
