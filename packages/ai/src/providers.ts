import {
  AIError,
  ProviderError,
  type AIRequest,
  type Ask,
  type Log,
} from "./types.js";

export type Provider = {
  name: string;
  model: string;
  /** 0 waits for as long as it takes. */
  timeoutMs: number;
  ask: (options: AIRequest, signal?: AbortSignal) => Promise<Completion>;
};
type ProviderOptions = {
  key: string;
  model?: string;
  timeoutMs?: number;
  /** Longest answer, including any thinking. */
  maxTokens?: number;
};
export const DEFAULT_MODELS = {
  google: "gemini-3.5-flash-lite",
  openrouter: "deepseek/deepseek-v4.1-flash",
} as const;
const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_TOKENS = 16_384;

export type Completion = {
  content: string | undefined;
  finishReason?: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  hasReasoningContent: boolean;
};

/** Reads an answer in the "result" envelope of Cloudflare. Reasoning is never content. */
export function normalizeCompletion(body: unknown): Completion {
  if (!body || typeof body !== "object")
    return { content: undefined, hasReasoningContent: false };
  const result = (body as { result?: unknown }).result;
  if (typeof result === "string")
    return { content: result, hasReasoningContent: false };
  if (!result || typeof result !== "object")
    return { content: undefined, hasReasoningContent: false };
  const envelope = result as {
    response?: unknown;
    choices?: Array<{
      finish_reason?: unknown;
      message?: { content?: unknown; reasoning_content?: unknown };
    }>;
    usage?: {
      prompt_tokens?: unknown;
      completion_tokens?: unknown;
      total_tokens?: unknown;
    };
  };
  const choice = envelope.choices?.[0];
  const content = choice?.message?.content;
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content
            .flatMap((part) =>
              typeof part === "object" &&
              part !== null &&
              "text" in part &&
              typeof part.text === "string"
                ? [part.text]
                : [],
            )
            .join("")
        : typeof envelope.response === "string"
          ? envelope.response
          : undefined;
  const token = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? value : undefined;
  return {
    content: text,
    ...(typeof choice?.finish_reason === "string"
      ? { finishReason: choice.finish_reason }
      : {}),
    ...(token(envelope.usage?.prompt_tokens) !== undefined
      ? { promptTokens: token(envelope.usage?.prompt_tokens) }
      : {}),
    ...(token(envelope.usage?.completion_tokens) !== undefined
      ? { completionTokens: token(envelope.usage?.completion_tokens) }
      : {}),
    ...(token(envelope.usage?.total_tokens) !== undefined
      ? { totalTokens: token(envelope.usage?.total_tokens) }
      : {}),
    hasReasoningContent: Boolean(choice?.message?.reasoning_content),
  };
}

export async function postJson(
  url: string,
  key: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  const raw = await response.text();
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    decoded = undefined;
  }
  const envelope = (decoded ?? {}) as {
    success?: boolean;
    errors?: unknown;
    // OpenRouter can report a failed model inside a 200 response.
    error?: { code?: unknown };
  };
  if (!response.ok || envelope.success === false || envelope.error) {
    const code = Number(envelope.error?.code);
    throw new ProviderError(
      `returned HTTP ${response.status}: ${JSON.stringify(envelope.error ?? envelope.errors ?? "").slice(0, 800)}`,
      response.ok ? code || undefined : response.status,
    );
  }
  return decoded;
}

export const openRouter = ({
  key,
  model = DEFAULT_MODELS.openrouter,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxTokens = DEFAULT_MAX_TOKENS,
  baseUrl = "https://openrouter.ai/api/v1",
}: ProviderOptions & { baseUrl?: string }): Provider => ({
  name: "OpenRouter",
  model,
  timeoutMs,
  ask: async (
    { messages, image, json, size, temperature, reasoning },
    signal,
  ) => {
    const firstUser = messages.findIndex(({ role }) => role === "user");
    const body = await postJson(
      `${baseUrl.replace(/\/$/, "")}/chat/completions`,
      key,
      {
        model,
        messages: messages.map((message, index) =>
          image && index === firstUser
            ? {
                role: message.role,
                content: [
                  { type: "text", text: message.content },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:${image.mimeType};base64,${image.base64}`,
                    },
                  },
                ],
              }
            : message,
        ),
        max_tokens: size === "word" ? 16 : maxTokens,
        temperature,
        reasoning: { effort: reasoning },
        ...(json ? { response_format: { type: "json_object" } } : {}),
      },
      signal,
    );
    // Cloudflare wraps the same kind of answer in "result".
    return normalizeCompletion({ result: body });
  },
});

export const google = ({
  key,
  model = DEFAULT_MODELS.google,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxTokens = DEFAULT_MAX_TOKENS,
}: ProviderOptions): Provider => {
  // Loaded on first use, as it is large and most visitors never need it.
  const load = async () => {
    const sdk = await import("@google/genai");
    const client = new sdk.GoogleGenAI({
      apiKey: key,
      // The default of five attempts keeps people waiting for minutes.
      httpOptions: { retryOptions: { attempts: 2, maxDelay: 3 } },
    });
    return { client, ...sdk };
  };
  let loaded: ReturnType<typeof load> | undefined;
  return {
    name: "Google Gemini",
    model,
    timeoutMs,
    // Gemini 3 models are meant to run at their own default temperature.
    ask: async ({ messages, image, json, size, reasoning }, signal) => {
      const { client, ApiError, ThinkingLevel } = await (loaded ??= load());
      const firstUser = messages.find(({ role }) => role === "user");
      const system = messages
        .filter(({ role }) => role === "system")
        .map(({ content }) => content)
        .join("\n");
      const response = await client.models
        .generateContent({
          model,
          contents: messages
            .filter(({ role }) => role !== "system")
            .map((message) => ({
              role: message.role === "assistant" ? "model" : "user",
              parts: [
                { text: message.content },
                ...(image && message === firstUser
                  ? [
                      {
                        inlineData: {
                          mimeType: image.mimeType,
                          data: image.base64,
                        },
                      },
                    ]
                  : []),
              ],
            })),
          config: {
            ...(system ? { systemInstruction: system } : {}),
            // Thinking counts too, and most models cannot turn it off.
            maxOutputTokens: size === "word" ? 512 : maxTokens,
            ...(json ? { responseMimeType: "application/json" } : {}),
            ...(/^gemini-[12]\b/.test(model)
              ? {}
              : {
                  thinkingConfig: {
                    // Only the Lite models offer less than "low".
                    thinkingLevel:
                      reasoning === "none" && model.includes("flash-lite")
                        ? ThinkingLevel.MINIMAL
                        : reasoning === "medium"
                          ? ThinkingLevel.MEDIUM
                          : ThinkingLevel.LOW,
                  },
                }),
            ...(signal ? { abortSignal: signal } : {}),
          },
        })
        .catch((error: unknown) => {
          if (error instanceof ApiError)
            throw new ProviderError(
              `returned HTTP ${error.status}: ${error.message.slice(0, 800)}`,
              error.status,
            );
          throw error;
        });
      const usage = response.usageMetadata;
      return {
        content: response.text,
        finishReason: (
          response.candidates?.[0]?.finishReason ??
          response.promptFeedback?.blockReason
        )?.toLowerCase(),
        promptTokens: usage?.promptTokenCount,
        completionTokens:
          (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
        totalTokens: usage?.totalTokenCount,
        hasReasoningContent: !!usage?.thoughtsTokenCount,
      };
    },
  };
};

/** Asks one provider and checks that it gave a whole answer. */
export async function complete(
  provider: Provider,
  options: AIRequest,
  log?: Log,
) {
  const startedAt = Date.now();
  const timeout = provider.timeoutMs
    ? AbortSignal.timeout(provider.timeoutMs)
    : undefined;
  const signals = [options.signal, timeout].filter((signal) => !!signal);
  let completion: Completion;
  try {
    completion = await provider.ask(
      options,
      signals.length ? AbortSignal.any(signals) : undefined,
    );
  } catch (error) {
    if (options.signal?.aborted)
      throw new AIError(499, "AI request was cancelled", "AI_CANCELLED");
    if (error instanceof ProviderError || error instanceof AIError) throw error;
    throw new ProviderError(
      timeout?.aborted
        ? "timed out"
        : `could not be reached (${error instanceof Error ? error.name : "unknown"})`,
    );
  }
  const { content, ...details } = completion;
  log?.("info", "AI completion received", {
    provider: provider.name,
    model: provider.model,
    size: options.size,
    ...details,
    responseLength: content?.length ?? 0,
    durationMs: Date.now() - startedAt,
  });
  if (
    options.size !== "word" &&
    ["length", "max_tokens", "max_completion_tokens"].includes(
      completion.finishReason ?? "",
    )
  )
    throw new AIError(
      502,
      "The AI ran out of room before finishing. Ask for something simpler.",
      "AI_TRUNCATED_COMPLETION",
    );
  if (!content?.trim())
    throw new AIError(
      502,
      "The AI returned an empty answer. Try again.",
      "AI_EMPTY_COMPLETION",
    );
  if (content.length > 150_000)
    throw new AIError(
      502,
      "The AI returned too much at once. Ask for something simpler.",
      "AI_OUTPUT_TOO_LARGE",
    );
  return content;
}

/** Says what is wrong in words that help the owner of the key. */
function ownKeyProblem(name: string, error: ProviderError) {
  const { status, message } = error;
  if (
    status === 401 ||
    status === 403 ||
    (status === 400 && /api[ _]?key/i.test(message))
  )
    return new AIError(
      400,
      `${name} did not accept your key. Check that it is complete and still active.`,
      "AI_KEY_REJECTED",
    );
  if (status === 402 || status === 429)
    return new AIError(
      429,
      `Your ${name} account is out of credit or has reached its limit.`,
      "AI_KEY_LIMIT",
    );
  if (status === 404 || (status === 400 && /model/i.test(message)))
    return new AIError(
      400,
      `${name} does not offer that model to your key. Check the model name.`,
      "AI_KEY_MODEL",
    );
  if (message === "timed out")
    return new AIError(504, `${name} took too long to answer.`, "AI_TIMEOUT");
  return new AIError(
    502,
    `${name} is not answering right now. Try again.`,
    "AI_PROVIDER_ERROR",
  );
}

/** Someone's own key. Only their browser uses it; no server ever gets it. */
export type OwnKey = {
  provider: "google" | "openrouter";
  key: string;
  model?: string;
};

export function askWithKey(own: OwnKey): Ask {
  const provider = (own.provider === "google" ? google : openRouter)(own);
  return async (request) => {
    try {
      return await complete(provider, request);
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      throw ownKeyProblem(provider.name, error);
    }
  };
}

/** Fails when the key or its model cannot be used. */
export async function checkKey(own: OwnKey) {
  try {
    await askWithKey(own)({
      messages: [{ role: "user", content: "Reply with the word ok." }],
      size: "word",
      temperature: 0,
      reasoning: "none",
    });
  } catch (error) {
    // An empty answer still means that the key works.
    if (!(error instanceof AIError && error.code === "AI_EMPTY_COMPLETION"))
      throw error;
  }
}
