export type AIMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};
export type AIImage = { base64: string; mimeType: string };
export type AIRequest = {
  messages: AIMessage[];
  /** Goes with the first message from the user. */
  image?: AIImage;
  /** Asks for a JSON object where the model supports that. */
  json?: boolean;
  size: "word" | "answer" | "drawing";
  temperature: number;
  reasoning: "none" | "low" | "medium";
  signal?: AbortSignal;
};
/** Sends one request to whichever AI is in use and returns its answer. */
export type Ask = (request: AIRequest) => Promise<string>;
export type Log = (
  level: "info" | "warn" | "error",
  message: string,
  fields: Record<string, unknown>,
) => void;

/** A problem with a message that can be shown to people. */
export class AIError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "AIError";
  }
}

/** The provider did not answer. Another provider may still. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
