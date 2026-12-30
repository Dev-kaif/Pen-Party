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
