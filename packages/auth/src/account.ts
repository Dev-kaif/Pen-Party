import { client } from "@repo/db/client";
import { hashPassword, isPassword } from "./passwords.js";

/** How Better Auth calls logging in with an email and a password. */
const PASSWORD = "credential";
const GOOGLE = "google";

/** What someone sees about their own account. */
export async function accountOf(userId: number, sessionId: number) {
  const user = await client.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      emailVerified: true,
      createdAt: true,
      accounts: { select: { providerId: true, password: true } },
      sessions: {
        where: { expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
        // Never the token, which is what a session is.
        select: { id: true, userAgent: true, createdAt: true },
      },
    },
  });
  const { accounts, sessions, ...rest } = user;
  return {
    ...rest,
    hasPassword: accounts.some(({ password }) => !!password),
    google: accounts.some(({ providerId }) => providerId === GOOGLE),
    sessions: sessions
      .map((session) => ({ ...session, current: session.id === sessionId }))
      .sort((a, b) => Number(b.current) - Number(a.current)),
  };
}

const passwordRow = (userId: number, password: string) => ({
  userId,
  providerId: PASSWORD,
  accountId: String(userId),
  password,
});

/** For accounts without a password. False if there is one already. */
export async function addPassword(userId: number, password: string) {
  const hash = await hashPassword(password);
  // The database allows one of them, whatever else happens right now.
  const { count } = await client.account.createMany({
    data: [passwordRow(userId, hash)],
    skipDuplicates: true,
  });
  return count === 1;
}

/**
 * Takes Google off an account. Without a password that would lock its owner
 * out, so the new one is saved together with it, or nothing is.
 */
export async function disconnectGoogle(userId: number, newPassword?: string) {
  const hash = newPassword ? await hashPassword(newPassword) : null;
  return client.$transaction(async (tx) => {
    // One at a time, or two requests could each rely on what the other takes.
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const existing = await tx.account.findFirst({
      where: { userId, providerId: PASSWORD, password: { not: null } },
      select: { id: true },
    });
    if (!existing) {
      if (!hash) return "password_required" as const;
      await tx.account.create({ data: passwordRow(userId, hash) });
    }
    await tx.account.deleteMany({ where: { userId, providerId: GOOGLE } });
    return "done" as const;
  });
}

/**
 * Deletes someone with their canvases and messages. What they drew in the
 * canvases of others stays there. Accounts without a password are confirmed
 * with their email address.
 */
export async function deleteAccount(
  userId: number,
  proof: { password?: string; email?: string },
) {
  const user = await client.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, accounts: { select: { password: true } } },
  });
  const hash = user.accounts.find(({ password }) => password)?.password;
  const proven = hash
    ? await isPassword(hash, proof.password ?? "")
    : proof.email?.trim().toLowerCase() === user.email.toLowerCase();
  if (!proven) return hash ? "wrong_password" : "wrong_email";
  await client.$transaction(
    async (tx) => {
      await tx.room.deleteMany({ where: { adminId: userId } });
      await tx.user.delete({ where: { id: userId } });
    },
    // Large canvases take a while.
    { timeout: 30_000 },
  );
  return "done";
}

/** Logs out one other device, or all of them. Never the one asking. */
export async function endOtherSessions(
  userId: number,
  currentId: number,
  id?: number,
) {
  await client.session.deleteMany({
    where: { userId, id: { not: currentId, ...(id && { equals: id }) } },
  });
}
