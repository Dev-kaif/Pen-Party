import type { AIImage, OwnKey } from "@repo/ai";
import axios from "../axios";
import { BACKEND_URL } from "../Config";
import { getOwnKey } from "./ownKey";

/*
 * With a personal key the browser asks Google or OpenRouter itself, so that
 * the key never reaches our server. Without one, our server does the asking.
 */

// Loaded only by people who use their own key.
const direct = () => import("@repo/ai");

async function toImage(blob: Blob): Promise<AIImage> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return { base64: url.slice(url.indexOf(",") + 1), mimeType: blob.type };
}

export async function requestDrawing<T>(
  mode: "generate" | "improve",
  {
    roomId,
    prompt,
    context,
    image,
    signal,
  }: {
    roomId: number;
    prompt: string;
    /** The selected elements as JSON, when improving. */
    context?: string;
    image?: Blob | null;
    signal: AbortSignal;
  },
): Promise<T> {
  const own = getOwnKey();
  if (own) {
    const { askWithKey, generateVector } = await direct();
    return (await generateVector(askWithKey(own), {
      prompt,
      context,
      image: image ? await toImage(image) : undefined,
      signal,
    })) as T;
  }
  const form = new FormData();
  form.append("roomId", String(roomId));
  form.append("prompt", prompt);
  if (context) form.append("context", context);
  if (image) form.append("image", image, "selection.png");
  const { data } = await axios.post<T>(
    `${BACKEND_URL}/api/${mode}/vector`,
    form,
    { signal },
  );
  return data;
}

export async function requestSolution(
  roomId: number,
  image: Blob,
  signal: AbortSignal,
) {
  const own = getOwnKey();
  if (own) {
    const { analyzeImage, askWithKey } = await direct();
    return analyzeImage(askWithKey(own), await toImage(image), signal);
  }
  const form = new FormData();
  form.append("roomId", String(roomId));
  form.append("image", image, "canvas.png");
  const { data } = await axios.post<{ analysisResult?: unknown[] }>(
    `${BACKEND_URL}/api/analyze/ai`,
    form,
    { signal },
  );
  return data.analysisResult ?? [];
}

export async function checkOwnKey(own: OwnKey) {
  const { checkKey } = await direct();
  await checkKey(own);
}
