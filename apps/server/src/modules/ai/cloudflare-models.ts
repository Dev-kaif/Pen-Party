export type CloudflareModelProfile = {
  tokenLimitField: "max_tokens" | "max_completion_tokens";
  supportsStructuredOutput: boolean;
  supportsVision?: boolean;
  reasoningOffParameters?: Record<string, unknown>;
};

type ProfileRule = {
  matches: RegExp;
  profile: CloudflareModelProfile;
};

// Provider-specific quirks live here; generation, validation and canvas code
// consume only capabilities and normalized content.
const profileRules: ProfileRule[] = [
  {
    matches: /@cf\/zai-org\/glm-4\.7-flash/i,
    profile: {
      tokenLimitField: "max_completion_tokens",
      supportsStructuredOutput: true,
      reasoningOffParameters: {
        chat_template_kwargs: { enable_thinking: false },
      },
    },
  },
  {
    matches: /@cf\/google\/gemma-4/i,
    profile: {
      tokenLimitField: "max_completion_tokens",
      supportsStructuredOutput: false,
      reasoningOffParameters: {
        chat_template_kwargs: { enable_thinking: false },
      },
    },
  },
  {
    matches: /@cf\/meta\/llama-3\.2-.*vision/i,
    profile: {
      tokenLimitField: "max_tokens",
      supportsStructuredOutput: false,
      supportsVision: true,
    },
  },
  ...[
    /@cf\/meta\/llama-3\.3-70b-instruct-fp8-fast/i,
    /@cf\/meta\/llama-3-8b-instruct/i,
    /@cf\/meta\/llama-3\.1-8b-instruct/i,
    /@hf\/nousresearch\/hermes-2-pro-mistral-7b/i,
    /@hf\/thebloke\/deepseek-coder-6\.7b-instruct-awq/i,
    /@cf\/deepseek-ai\/deepseek-r1-distill-qwen-32b/i,
  ].map((matches) => ({
    matches,
    profile: {
      tokenLimitField: "max_tokens" as const,
      supportsStructuredOutput: true,
    },
  })),
];

const defaultProfile: CloudflareModelProfile = {
  tokenLimitField: "max_tokens",
  supportsStructuredOutput: false,
};

export function cloudflareModelProfile(model: string): CloudflareModelProfile {
  return (
    profileRules.find((rule) => rule.matches.test(model))?.profile ??
    defaultProfile
  );
}

export function cloudflareModelRequestParameters(options: {
  profile: CloudflareModelProfile;
  maxTokens: number;
  temperature: number;
  responseFormat?: Record<string, unknown>;
  disableReasoning?: boolean;
}) {
  const { profile } = options;
  const body: Record<string, unknown> = {
    [profile.tokenLimitField]: options.maxTokens,
    temperature: options.temperature,
  };
  if (options.disableReasoning && profile.reasoningOffParameters)
    Object.assign(body, profile.reasoningOffParameters);
  if (options.responseFormat && profile.supportsStructuredOutput)
    body.response_format = options.responseFormat;
  return body;
}

export type NormalizedCloudflareCompletion = {
  content: string | undefined;
  finishReason?: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  hasReasoningContent: boolean;
};

/** Normalizes supported Cloudflare response envelopes; reasoning is never content. */
export function normalizeCloudflareCompletion(
  body: unknown,
): NormalizedCloudflareCompletion {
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
