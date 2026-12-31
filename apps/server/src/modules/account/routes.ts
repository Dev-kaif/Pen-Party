import { Router, type Router as ExpressRouter } from "express";
import { z } from "zod";
import {
  accountOf,
  addPassword,
  deleteAccount,
  disconnectGoogle,
  endOtherSessions,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@repo/auth";
import { MAX_ID } from "@repo/common/schemas";
import { auth } from "../../middleware/auth.js";
import { AppError } from "../../errors.js";

/** What Better Auth does not do, or only for sessions younger than a day. */
const router: ExpressRouter = Router();
router.use("/account", auth);

const newPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(PASSWORD_MAX_LENGTH);

function read<T>(schema: z.ZodType<T>, body: unknown) {
  const input = schema.safeParse(body ?? {});
  if (!input.success)
    throw new AppError(
      400,
      `Use ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`,
      "INVALID_PASSWORD",
    );
  return input.data;
}

router.get("/account", async (req, res, next) => {
  try {
    const { id, sessionId } = req.user!;
    res.json({ account: await accountOf(id, sessionId) });
  } catch (error) {
    next(error);
  }
});

router.post("/account/password", async (req, res, next) => {
  try {
    const input = read(z.object({ newPassword }), req.body);
    if (!(await addPassword(req.user!.id, input.newPassword)))
      throw new AppError(
        409,
        "This account already has a password.",
        "PASSWORD_ALREADY_SET",
      );
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.post("/account/google/disconnect", async (req, res, next) => {
  try {
    const input = read(
      z.object({ newPassword: newPassword.optional() }),
      req.body,
    );
    const result = await disconnectGoogle(req.user!.id, input.newPassword);
    if (result === "password_required")
      throw new AppError(
        409,
        "Set a password first. Without Google there would be no way to log in.",
        "PASSWORD_REQUIRED",
      );
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.delete("/account/sessions{/:id}", async (req, res, next) => {
  try {
    const { id, sessionId } = req.user!;
    const target = req.params.id ? Number(req.params.id) : undefined;
    if (
      target !== undefined &&
      !(Number.isSafeInteger(target) && target > 0 && target <= MAX_ID)
    )
      throw new AppError(400, "Invalid session ID", "INVALID_SESSION_ID");
    await endOtherSessions(id, sessionId, target);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

/** A POST, as not everything passes on the body of a DELETE. */
router.post("/account/delete", async (req, res, next) => {
  try {
    const proof = read(
      z.object({
        password: z.string().max(PASSWORD_MAX_LENGTH).optional(),
        email: z.string().max(254).optional(),
      }),
      req.body,
    );
    const result = await deleteAccount(req.user!.id, proof);
    if (result === "wrong_password")
      throw new AppError(400, "Wrong password.", "WRONG_PASSWORD");
    if (result === "wrong_email")
      throw new AppError(
        400,
        "This is not the email address of your account.",
        "WRONG_EMAIL",
      );
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
