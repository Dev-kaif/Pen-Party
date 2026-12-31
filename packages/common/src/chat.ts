/** The longest message, as counted by `maxlength` in the browser. */
export const CHAT_MAX_LENGTH = 1000;
export const CHAT_PAGE_SIZE = 50;

const CHAT_COMMANDS = ["draw", "improve", "solve"] as const;
export type ChatCommand = (typeof CHAT_COMMANDS)[number];

/**
 * The AI command a message starts with, and what comes after it. The server
 * reads commands with this too, so nobody can hide one from it.
 */
export function readChatCommand(text: string) {
  const match = /^\/(draw|improve|solve)(?:\s+([\s\S]*))?$/.exec(text.trim());
  return match
    ? { command: match[1] as ChatCommand, request: match[2]?.trim() ?? "" }
    : null;
}

/** A problem as the AI read it, and what it made of it. */
export type SolvedProblem = {
  problem: string;
  steps: string[];
  /** Used for the chat and the canvas alike. Null when there is none. */
  answer: string | null;
  /** What is not given but needed, when it was read but cannot be solved. */
  missing?: string;
};
export type AiReply =
  /** No problems at all means that nothing could be read. */
  | { kind: "solution"; problems: SolvedProblem[] }
  | { kind: "text"; text: string }
  /** What /draw made, or what /improve turned something into. */
  | {
      kind: "drawing";
      title: string;
      /** Empty when it was too large to keep a copy of in the chat. */
      elements: DrawnElement[];
      /** What was there before it was improved. */
      before?: DrawnElement[];
    };
export type DrawnElement = Record<string, unknown> & {
  id: string;
  type: string;
};
/** How large a drawing in the chat can be, as JSON. */
export const DRAWING_MAX_LENGTH = 200_000;
/** Stands in `elementIds` for a drawing that its sender did not keep. */
export const NOT_KEPT = "not-kept";

/** "= 810", or "x = 4" for answers that already say what they are. */
export function answerLabel({ problem, answer }: SolvedProblem) {
  if (!answer) return "";
  const isValue =
    !/[=<>≤≥≈]/.test(answer) &&
    /^[-−+±]?\s*(?:[\d.(√π∞]|[a-z](?=$|\s*[-−+×÷^²³(\d]))/i.test(answer);
  // "3 + 4 =" already has the sign.
  return isValue && !/=\s*\??\s*$/.test(problem) ? `= ${answer}` : answer;
}

/** How problems are told apart, in the chat and on the canvas. */
export const problemNumber = (index: number, count: number) =>
  count > 1 ? `(${index + 1})` : "";

export type ChatMessage = {
  id: number;
  clientId: string;
  userId: number;
  name: string;
  text: string;
  command: ChatCommand | null;
  /** What the command added to the canvas, once its sender kept it. */
  elementIds: string[];
  /** Set on messages from the AI. `userId` is then who asked for it. */
  reply: AiReply | null;
  /** The message the AI answers, or the solution a question is about. */
  replyToId: number | null;
  /** Only its sender has it, until they keep what the AI made. */
  isPrivate: boolean;
  createdAt: string;
};
export type ChatPage = {
  /** Oldest first. */
  messages: ChatMessage[];
  hasMore: boolean;
  /** Messages from others that this person has not seen. */
  unread: number;
};
export type ChatRejection = "rate" | "forbidden" | "not_in_room";
