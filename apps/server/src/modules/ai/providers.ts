import {
  AIError,
  complete,
  google,
  normalizeCompletion,
  openRouter,
  postJson,
  ProviderError,
  type Ask,
  type Log,
  type Provider,
} from "@repo/ai";
import { serverEnv, type AIProviderName } from "@repo/backend/env";
import { logger } from "@repo/backend/logger";
import {
  cloudflareModelProfile,
  cloudflareModelRequestParameters,
} from "./cloudflare-models.js";

const env = serverEnv();
export const log: Log = (level, message, fields) =>
  logger[level](message, fields);

const cloudflare = (): Provider => {
  const model = env.CLOUDFLARE_AI_MODEL!;
  const profile = cloudflareModelProfile(model);
  return {
    name: "Cloudflare Workers AI",
    model,
    timeoutMs: env.CLOUDFLARE_AI_TIMEOUT_MS,
    ask: async ({ messages, image, json, size, temperature }, signal) => {
      if (image && profile.supportsVision === false)
        throw new AIError(
          400,
          "The configured AI model does not support image input",
          "AI_MODEL_NO_VISION",
        );
      const path = model.split("/").map(encodeURIComponent).join("/");
      return normalizeCompletion(
        await postJson(
          `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID!)}/ai/run/${path}`,
          env.CLOUDFLARE_API_TOKEN!,
          {
            messages,
            ...cloudflareModelRequestParameters({
              profile,
              maxTokens:
                size === "word"
                  ? 16
                  : size === "answer"
                    ? env.CLOUDFLARE_AI_MAX_COMPLETION_TOKENS
                    : env.CLOUDFLARE_AI_VECTOR_MAX_COMPLETION_TOKENS,
              temperature,
              responseFormat: json ? { type: "json_object" } : undefined,
              disableReasoning: size !== "answer",
            }),
            ...(image ? { image: image.base64 } : {}),
          },
          signal,
        ),
      );
    },
  };
};

const create: Record<AIProviderName, () => Provider> = {
  openrouter: () =>
    openRouter({
      key: env.OPENROUTER_API_KEY!,
      model: env.OPENROUTER_MODEL,
      timeoutMs: env.OPENROUTER_TIMEOUT_MS,
      maxTokens: env.OPENROUTER_MAX_COMPLETION_TOKENS,
      baseUrl: env.OPENROUTER_BASE_URL,
    }),
  google: () =>
    google({
      key: env.GEMINI_API_KEY!,
      model: env.GEMINI_MODEL,
      timeoutMs: env.GEMINI_TIMEOUT_MS,
      maxTokens: env.GEMINI_MAX_COMPLETION_TOKENS,
    }),
  cloudflare,
};
const providers = env.AI_PROVIDERS_IN_ORDER.map((name) => create[name]());
logger.info("AI providers ready", {
  providers: providers.map(({ name, model }) => `${name} (${model})`),
});

/** Asks the first provider in AI_PROVIDER, then the next ones if it fails. */
export const completeAI: Ask = async (options) => {
  let last: ProviderError | undefined;
  for (const provider of providers) {
    try {
      return await complete(provider, options, log);
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      last = error;
      logger.error("AI provider failed", {
        provider: provider.name,
        model: provider.model,
        providerStatus: error.status,
        detail: error.message,
      });
    }
  }
  if (last?.message === "timed out")
    throw new AIError(
      504,
      "The AI took too long to answer. Try again.",
      "AI_TIMEOUT",
    );
  if (
    last?.status === 402 ||
    last?.status === 429 ||
    (last?.status === 403 && /limit|credit|quota/i.test(last.message))
  )
    throw new AIError(
      503,
      "The AI is busy or this app has used up its AI budget. Try again later.",
      "AI_PROVIDER_LIMIT",
    );
  throw last ?? new Error("No AI provider is configured");
};
