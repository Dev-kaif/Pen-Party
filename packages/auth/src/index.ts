import type { IncomingHttpHeaders } from "node:http";
import bcrypt from "bcrypt";
import { APIError } from "better-auth/api";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { authEnv } from "@repo/backend/env";
import { client } from "@repo/db/client";

const env = authEnv();
const NAME_MAX_LENGTH = 50;

/** Other people in a room see this name, so it cannot be empty or endless. */
function cleanName(name: string) {
  const cleaned = name.trim();
  if (
    !cleaned ||
    cleaned.length > NAME_MAX_LENGTH ||
    // Neither half an emoji nor a null character can be stored.
    /[\0\p{Surrogate}]/u.test(cleaned)
  )
    throw new APIError("BAD_REQUEST", {
      code: "INVALID_NAME",
      message: `Enter a name of up to ${NAME_MAX_LENGTH} characters`,
    });
  return cleaned;
}

/** Both servers use this, so that a session means the same to each of them. */
export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: env.CORS_ORIGINS,
  database: prismaAdapter(client, {
    provider: "postgresql",
    transaction: true,
  }),
  emailAndPassword: {
    enabled: true,
    // Bcrypt, so that passwords from before Better Auth keep working.
    password: {
      hash: (password) => bcrypt.hash(password, 12),
      verify: ({ hash, password }) => bcrypt.compare(password, hash),
    },
  },
  user: { fields: { image: "photo" } },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: { ...user, name: cleanName(user.name) },
        }),
      },
      update: {
        before: async (user) => ({
          data:
            user.name === undefined
              ? user
              : { ...user, name: cleanName(user.name) },
        }),
      },
    },
  },
  // The HTTP server limits attempts itself, by the address its proxy reports.
  rateLimit: { enabled: false },
  advanced: {
    // Users already had numeric ids.
    database: { generateId: "serial" },
    // Part of the cookie's name, so both servers have to agree on it.
    useSecureCookies: env.NODE_ENV === "production",
    crossSubDomainCookies: env.COOKIE_DOMAIN
      ? { enabled: true, domain: env.COOKIE_DOMAIN }
      : undefined,
  },
});

export const authHandler = toNodeHandler(auth);

/** Who a request comes from, by its session cookie, or null. */
export async function sessionFromHeaders(headers: IncomingHttpHeaders) {
  const found = await auth.api.getSession({
    headers: fromNodeHeaders(headers),
    // Only the browser's own check extends a session. Doing it here would
    // extend it in the database without renewing the cookie.
    query: { disableRefresh: true },
  });
  return (
    found && {
      id: Number(found.session.id),
      userId: Number(found.user.id),
      name: found.user.name,
      expiresAt: found.session.expiresAt.getTime(),
    }
  );
}

/** When a session ends, in milliseconds, or null if it already has. */
export async function sessionExpiry(id: number) {
  const session = await client.session.findUnique({
    where: { id },
    select: { expiresAt: true },
  });
  const expiresAt = session?.expiresAt.getTime() ?? 0;
  return expiresAt > Date.now() ? expiresAt : null;
}
