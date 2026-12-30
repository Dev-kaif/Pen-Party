import type { NextFunction, Request, Response } from "express";
import { sessionFromHeaders } from "@repo/auth";
declare global {
  // Express uses declaration merging to add authenticated request state.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: { id: number };
    }
  }
}

export async function auth(req: Request, res: Response, next: NextFunction) {
  // Express passes a failure, such as a lost database, to the error handler.
  const session = await sessionFromHeaders(req.headers);
  if (!session) {
    res.status(401).json({ message: "Please log in", code: "SIGNED_OUT" });
    return;
  }
  req.user = { id: session.userId };
  next();
}
