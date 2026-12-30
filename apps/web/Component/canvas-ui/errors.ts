import axios from "axios";

/** Prefers the explanation from the server over "Request failed with status…". */
export function apiErrorMessage(error: unknown, fallback: string) {
  if (axios.isAxiosError(error)) {
    if (!error.response)
      return "The server could not be reached. Check your connection.";
    const message = (error.response.data as { message?: unknown } | undefined)
      ?.message;
    return typeof message === "string" ? message : fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

/** The free AI requests are used up, by this person or by everyone. */
export function isAiQuotaError(error: unknown) {
  const code = axios.isAxiosError(error)
    ? (error.response?.data as { code?: unknown } | undefined)?.code
    : undefined;
  return code === "AI_DAILY_LIMIT" || code === "AI_PROVIDER_LIMIT";
}
