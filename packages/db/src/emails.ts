import { client } from "./index.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const PER_RECIPIENT = [
  { limit: 1, windowMs: MINUTE },
  { limit: 6, windowMs: DAY },
];
/** Enough for a class that signs up together, behind one address. */
const PER_SENDER = { limit: 40, windowMs: 60 * MINUTE };
/** Any number that nothing else locks. */
const LOCK = 7_301_226;

/**
 * Counts an email that is about to be sent, unless that would be too many for
 * who gets it, for who asks, or for everyone together. This is in the
 * database, so that a restart or a second server does not start over.
 */
export async function reserveEmail({
  recipient,
  sender,
  dailyLimit,
}: {
  recipient: string;
  sender: string;
  dailyLimit: number;
}): Promise<{ allowed: true } | { allowed: false; retryAfterMs: number }> {
  return client.$transaction(async (tx) => {
    // One at a time, or requests at the same moment would not see each other.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK}::bigint)`;
    const now = Date.now();
    await tx.emailRequest.deleteMany({
      where: { createdAt: { lt: new Date(now - DAY) } },
    });
    const rules = [
      ...PER_RECIPIENT.map((rule) => ({ ...rule, where: { recipient } })),
      { ...PER_SENDER, where: { sender } },
      { limit: dailyLimit, windowMs: DAY, where: {} },
    ];
    let retryAfterMs = 0;
    for (const { limit, windowMs, where } of rules) {
      // The one that has to be forgotten before there is room again.
      const blocking = await tx.emailRequest.findFirst({
        where: { ...where, createdAt: { gt: new Date(now - windowMs) } },
        orderBy: { createdAt: "desc" },
        skip: limit - 1,
        select: { createdAt: true },
      });
      if (blocking)
        retryAfterMs = Math.max(
          retryAfterMs,
          blocking.createdAt.getTime() + windowMs - now,
        );
    }
    if (retryAfterMs > 0) return { allowed: false, retryAfterMs };
    await tx.emailRequest.create({
      data: { recipient, sender, createdAt: new Date(now) },
    });
    return { allowed: true };
  });
}
