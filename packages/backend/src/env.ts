import "dotenv/config";
import { z } from "zod";

const shared = z.object({
  DATABASE_URL: z.string().url().optional(),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

/** An empty line in an .env file counts as not set. */
const optionalSetting = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const AI_PROVIDERS = {
  openrouter: ["OPENROUTER_API_KEY"],
  google: ["GEMINI_API_KEY"],
  cloudflare: [
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "CLOUDFLARE_AI_MODEL",
  ],
} as const;
export type AIProviderName = keyof typeof AI_PROVIDERS;
const AI_PROVIDER_ALIASES: Record<string, AIProviderName> = {
  gemini: "google",
  cf: "cloudflare",
};

/** Which AI providers to use, in order. Later ones are backups. */
function chooseProviders(env: Record<string, unknown>): AIProviderName[] {
  const names = Object.keys(AI_PROVIDERS) as AIProviderName[];
  const missing = (name: AIProviderName) =>
    AI_PROVIDERS[name].filter((key) => !env[key]);
  const fail = (message: string) =>
    new Error(`Invalid HTTP server environment: ${message}`);
  const wanted = String(env.AI_PROVIDER ?? "")
    .toLowerCase()
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  if (!wanted.length) {
    const ready = names.filter((name) => !missing(name).length);
    if (!ready.length)
      throw fail(
        `set AI_PROVIDER to ${names.join(", ")}, and the key for it (${names.map((name) => AI_PROVIDERS[name][0]).join(", ")})`,
      );
    return ready;
  }
  const chosen = wanted.map((name) => {
    const provider =
      AI_PROVIDER_ALIASES[name] ?? names.find((known) => known === name);
    if (!provider)
      throw fail(`AI_PROVIDER "${name}" is not one of ${names.join(", ")}`);
    if (missing(provider).length)
      throw fail(
        `AI_PROVIDER includes ${provider}, which needs ${missing(provider).join(", ")}`,
      );
    return provider;
  });
  return [...new Set(chosen)];
}

function parse(schema: z.ZodTypeAny, service: string) {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid ${service} environment: ${details}`);
  }
  return result.data;
}

/** Read by both servers, and needs the same values in each. */
export const authEnv = () => {
  const env = parse(
    shared.extend({
      BETTER_AUTH_SECRET: z
        .string()
        .min(32, "needs at least 32 random characters"),
      BETTER_AUTH_URL: optionalSetting.pipe(z.string().url().optional()),
      COOKIE_DOMAIN: optionalSetting,
      CORS_ORIGINS: optionalSetting,
      RESEND_API_KEY: optionalSetting,
      EMAIL_FROM: optionalSetting,
      EMAIL_DAILY_LIMIT: z.coerce.number().int().positive().default(100),
      RESEND_BASE_URL: z.string().url().default("https://api.resend.com"),
      GOOGLE_CLIENT_ID: optionalSetting,
      GOOGLE_CLIENT_SECRET: optionalSetting,
    }),
    "authentication",
  ) as {
    BETTER_AUTH_SECRET: string;
    BETTER_AUTH_URL?: string;
    COOKIE_DOMAIN?: string;
    CORS_ORIGINS?: string;
    RESEND_API_KEY?: string;
    EMAIL_FROM?: string;
    EMAIL_DAILY_LIMIT: number;
    RESEND_BASE_URL: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    NODE_ENV: "development" | "test" | "production";
  };
  for (const [one, other] of [
    ["RESEND_API_KEY", "EMAIL_FROM"],
    ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  ] as const)
    if (!env[one] !== !env[other])
      throw new Error(
        `Invalid authentication environment: ${one} and ${other} have to be set together`,
      );
  if (env.NODE_ENV === "production" && !env.CORS_ORIGINS)
    throw new Error(
      "Invalid authentication environment: CORS_ORIGINS must be the address of the web app",
    );
  return {
    ...env,
    // Otherwise Better Auth would believe whatever address a request claims.
    BETTER_AUTH_URL:
      env.BETTER_AUTH_URL ?? `http://localhost:${process.env.PORT || 5000}`,
    CORS_ORIGINS: (env.CORS_ORIGINS ?? "http://localhost:3000")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
};

export const serverEnv = () => {
  const env = parse(
    shared.extend({
      DATABASE_URL: z.string().min(1),
      AI_PROVIDER: optionalSetting,
      GEMINI_API_KEY: optionalSetting,
      GEMINI_MODEL: z
        .string()
        .trim()
        .regex(/^[\w.-]+$/)
        .default("gemini-3.5-flash-lite"),
      GEMINI_TIMEOUT_MS: z.coerce
        .number()
        .int()
        .min(1000)
        .max(900_000)
        .default(120_000),
      GEMINI_MAX_COMPLETION_TOKENS: z.coerce
        .number()
        .int()
        .min(512)
        .max(64_000)
        .default(16_384),
      OPENROUTER_API_KEY: optionalSetting,
      OPENROUTER_MODEL: z
        .string()
        .trim()
        .regex(/^~?[\w.-]+\/[\w.:-]+$/)
        .default("deepseek/deepseek-v4.1-flash"),
      OPENROUTER_BASE_URL: z
        .string()
        .url()
        .default("https://openrouter.ai/api/v1"),
      OPENROUTER_TIMEOUT_MS: z.coerce
        .number()
        .int()
        .min(1000)
        .max(900_000)
        .default(120_000),
      OPENROUTER_MAX_COMPLETION_TOKENS: z.coerce
        .number()
        .int()
        .min(512)
        .max(64_000)
        .default(16_384),
      CLOUDFLARE_API_TOKEN: optionalSetting,
      CLOUDFLARE_ACCOUNT_ID: optionalSetting,
      CLOUDFLARE_AI_MODEL: optionalSetting.pipe(
        z
          .string()
          .regex(/^[\w@.-]+(?:\/[\w@.-]+)*$/)
          .optional(),
      ),
      AI_DAILY_LIMIT: z.coerce.number().int().positive().default(30),
      CLOUDFLARE_AI_TIMEOUT_MS: z.coerce
        .number()
        .int()
        .min(0)
        .max(900_000)
        .default(0),
      CLOUDFLARE_AI_MAX_COMPLETION_TOKENS: z.coerce
        .number()
        .int()
        .min(128)
        .max(16_384)
        .default(2048),
      CLOUDFLARE_AI_VECTOR_MAX_COMPLETION_TOKENS: z.coerce
        .number()
        .int()
        .min(128)
        .max(16_384)
        .default(4096),
      PORT: z.coerce.number().int().positive().default(5000),
      HOST: z.string().default("0.0.0.0"),
      AI_RATE_LIMIT: z.coerce.number().int().positive().default(10),
      AI_RATE_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
      AI_MAX_CONCURRENT_PER_USER: z.coerce.number().int().positive().default(2),
    }),
    "HTTP server",
  ) as {
    DATABASE_URL: string;
    GEMINI_API_KEY?: string;
    GEMINI_MODEL: string;
    GEMINI_TIMEOUT_MS: number;
    GEMINI_MAX_COMPLETION_TOKENS: number;
    OPENROUTER_API_KEY?: string;
    OPENROUTER_MODEL: string;
    OPENROUTER_BASE_URL: string;
    OPENROUTER_TIMEOUT_MS: number;
    OPENROUTER_MAX_COMPLETION_TOKENS: number;
    CLOUDFLARE_API_TOKEN?: string;
    CLOUDFLARE_ACCOUNT_ID?: string;
    CLOUDFLARE_AI_MODEL?: string;
    AI_DAILY_LIMIT: number;
    CLOUDFLARE_AI_TIMEOUT_MS: number;
    CLOUDFLARE_AI_MAX_COMPLETION_TOKENS: number;
    CLOUDFLARE_AI_VECTOR_MAX_COMPLETION_TOKENS: number;
    PORT: number;
    HOST: string;
    AI_RATE_LIMIT: number;
    AI_RATE_WINDOW_MS: number;
    AI_MAX_CONCURRENT_PER_USER: number;
    NODE_ENV: "development" | "test" | "production";
  };
  const AI_PROVIDERS_IN_ORDER = chooseProviders(env);
  return { ...env, AI_PROVIDERS_IN_ORDER };
};

export const websocketEnv = () =>
  parse(
    shared.extend({
      DATABASE_URL: z.string().min(1),
      PORT: z.coerce.number().int().positive().default(8000),
      HOST: z.string().default("0.0.0.0"),
      WS_MAX_PAYLOAD_BYTES: z.coerce
        .number()
        .int()
        .positive()
        .max(100 * 1024 * 1024)
        .default(20 * 1024 * 1024),
      WS_MESSAGE_RATE_LIMIT: z.coerce.number().int().positive().default(500),
      WS_MESSAGE_RATE_WINDOW_MS: z.coerce
        .number()
        .int()
        .positive()
        .default(10_000),
    }),
    "WebSocket service",
  ) as {
    DATABASE_URL: string;
    PORT: number;
    HOST: string;
    WS_MAX_PAYLOAD_BYTES: number;
    WS_MESSAGE_RATE_LIMIT: number;
    WS_MESSAGE_RATE_WINDOW_MS: number;
    NODE_ENV: "development" | "test" | "production";
  };
