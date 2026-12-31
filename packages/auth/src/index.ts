import { createHmac } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { z } from "zod";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { authEnv } from "@repo/backend/env";
import { client } from "@repo/db/client";
import { reserveEmail } from "@repo/db/emails";
import { sendEmail, type EmailKind, type EmailSettings } from "./emails.js";
import { nameFromProfile, nameProblem } from "./names.js";
import {
  hashPassword,
  isPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "./passwords.js";

export * from "./account.js";
export { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH };

const env = authEnv();

/** Without a key nothing is sent, and people can use their account at once. */
const email: EmailSettings | null =
  env.RESEND_API_KEY && env.EMAIL_FROM
    ? {
        apiKey: env.RESEND_API_KEY,
        from: env.EMAIL_FROM,
        baseUrl: env.RESEND_BASE_URL,
      }
    : null;
const google =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      }
    : null;

/** What the login page can offer. */
export const authFeatures = { email: !!email, google: !!google };

const VERIFY_SECONDS = 24 * 60 * 60;
const RESET_SECONDS = 60 * 60;

/**
 * The page of the web app that an email leads to. It asks for a click before
 * anything happens, because mail scanners open every link they see.
 */
function pageLink(page: string, params: Record<string, string> = {}) {
  const url = new URL(page, env.CORS_ORIGINS[0]);
  for (const [name, value] of Object.entries(params))
    url.searchParams.set(name, value);
  return url.href;
}

/** Where someone was going, if that is a page they can be sent to. */
function nextFrom(link: string): Record<string, string> {
  try {
    const callback = new URL(link).searchParams.get("callbackURL") ?? "";
    const next = new URL(callback, env.CORS_ORIGINS[0]).pathname;
    return /^\/(join|canvas)\/[\w-]{1,40}$/.test(next) ? { next } : {};
  } catch {
    return {};
  }
}

/** Not waited for: how long it takes would tell whether an account exists. */
function deliver(kind: EmailKind, to: string, url: string) {
  if (email) void sendEmail(email, kind, to, url);
  return Promise.resolve();
}

const hash = (value: string) =>
  createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(`email-limit:${value}`)
    .digest("base64url");

/** The inbox behind an address: name+anything arrives at name. */
function inboxOf(address: string) {
  const [local = "", domain = ""] = address.trim().toLowerCase().split("@");
  const name = local.split("+")[0]!;
  return /^(gmail|googlemail)\.com$/.test(domain)
    ? `${name.replaceAll(".", "")}@gmail.com`
    : `${name}@${domain}`;
}

const SENDS_EMAIL = new Set([
  "/sign-up/email",
  "/request-password-reset",
  "/send-verification-email",
]);

/**
 * Runs before every request that can lead to an email. It counts the request
 * whether or not the address has an account, so the answer never tells.
 */
const limitEmails = createAuthMiddleware(async (ctx) => {
  // Calls from our own code come without a request.
  if (!email || !ctx.request || !SENDS_EMAIL.has(ctx.path)) return;
  const body = ctx.body as Record<string, unknown> | undefined;
  const address = body?.email;
  // Better Auth refuses these itself, and then sends nothing.
  if (typeof address !== "string" || !z.email().safeParse(address).success)
    return;
  if (address.length > 254)
    throw new APIError("BAD_REQUEST", {
      code: "INVALID_EMAIL",
      message: "Invalid email",
    });
  if (ctx.path === "/sign-up/email") {
    cleanName(String(body?.name ?? ""));
    const { length } = String(body?.password ?? "");
    if (length < PASSWORD_MIN_LENGTH || length > PASSWORD_MAX_LENGTH) return;
  }
  const result = await reserveEmail({
    recipient: hash(inboxOf(address)),
    sender: hash(getIP(ctx.request, ctx.context.options) ?? "unknown"),
    dailyLimit: env.EMAIL_DAILY_LIMIT,
  });
  if (!result.allowed) {
    const seconds = Math.ceil(result.retryAfterMs / 1000);
    throw new APIError(
      "TOO_MANY_REQUESTS",
      { code: "TOO_MANY_EMAILS", message: "Too many emails", seconds },
      { "Retry-After": String(seconds) },
    );
  }
});

/** Other people in a room see this name. */
function cleanName(name: string) {
  const problem = nameProblem(name);
  if (problem)
    throw new APIError("BAD_REQUEST", {
      code: "INVALID_NAME",
      message: problem,
    });
  return name.trim();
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
    minPasswordLength: PASSWORD_MIN_LENGTH,
    maxPasswordLength: PASSWORD_MAX_LENGTH,
    // Until then nobody can use an account made with the address of another.
    requireEmailVerification: !!email,
    resetPasswordTokenExpiresIn: RESET_SECONDS,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: email
      ? ({ user, token }) =>
          deliver("reset", user.email, pageLink("/auth/reset", { token }))
      : undefined,
    // The link was in their inbox, so the address is theirs.
    onPasswordReset: async ({ user }) => {
      await client.user.update({
        where: { id: Number(user.id) },
        data: { emailVerified: true },
      });
    },
    onExistingUserSignUp: async ({ user }) => {
      if (user.emailVerified)
        return deliver(
          "exists",
          user.email,
          pageLink("/auth", { login: "true" }),
        );
      // Whoever signed up first may not be the owner of the address, and knows
      // the password. Confirming would let them in, so it is replaced instead.
      await auth.api.requestPasswordReset({ body: { email: user.email } });
    },
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => isPassword(hash, password),
    },
  },
  emailVerification: {
    expiresIn: VERIFY_SECONDS,
    autoSignInAfterVerification: true,
    sendOnSignUp: !!email,
    sendVerificationEmail: email
      ? ({ user, url, token }) =>
          deliver(
            "verify",
            user.email,
            pageLink("/auth/verify", { token, ...nextFrom(url) }),
          )
      : undefined,
  },
  socialProviders: google
    ? {
        google: {
          ...google,
          prompt: "select_account",
          disableIdTokenSignIn: true,
          mapProfileToUser: ({ name }) => ({ name: nameFromProfile(name) }),
        },
      }
    : {},
  account: { updateAccountOnSignIn: false },
  hooks: { before: limitEmails },
  user: { fields: { image: "photo" } },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          // Nothing shows a photo, and its address could be anything.
          data: { ...user, name: cleanName(user.name), image: null },
        }),
      },
      update: {
        before: async (user) => ({
          data: {
            ...user,
            ...(user.name !== undefined && { name: cleanName(user.name) }),
            ...(user.image !== undefined && { image: null }),
          },
        }),
      },
    },
    account: {
      create: {
        // Only who someone is matters. Nothing here uses Google for them.
        before: async (account) => ({
          data: {
            ...account,
            accessToken: null,
            refreshToken: null,
            idToken: null,
          },
        }),
      },
    },
  },
  // The HTTP server limits attempts itself, by the address its proxy reports.
  rateLimit: { enabled: false },
  advanced: {
    // Set by the HTTP server. What a visitor sends in it is overwritten.
    ipAddress: { ipAddressHeaders: ["x-client-ip"] },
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
