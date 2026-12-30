"use client";

import { useSyncExternalStore } from "react";
import type { OwnKey } from "@repo/ai";
import { getUserId } from "../auth/session";

export type { OwnKey };

export const KEY_PROVIDERS = {
  google: {
    name: "Google Gemini",
    model: "gemini-3.5-flash-lite",
    getKey: "https://aistudio.google.com/apikey",
  },
  openrouter: {
    name: "OpenRouter",
    model: "deepseek/deepseek-v4.1-flash",
    getKey: "https://openrouter.ai/settings/keys",
  },
} as const;

const STORAGE_KEY = "sketchwiz:ai-key";
const CHANGED = "ai-key:changed";

function read(): string | null {
  try {
    return (
      sessionStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

function parse(text: string | null): OwnKey | null {
  try {
    const saved = JSON.parse(text!) as OwnKey & { userId: number };
    // Someone else may have signed in on this browser since.
    if (saved.userId !== getUserId()) return null;
    if (!(saved.provider in KEY_PROVIDERS) || typeof saved.key !== "string")
      return null;
    const { provider, key, model } = saved;
    return { provider, key, model };
  } catch {
    return null;
  }
}

export const getOwnKey = () => parse(read());

/** The key is only ever kept in this browser, never sent to our server. */
export function saveOwnKey(own: OwnKey, remember: boolean) {
  forgetOwnKey();
  (remember ? localStorage : sessionStorage).setItem(
    STORAGE_KEY,
    JSON.stringify({ ...own, userId: getUserId() }),
  );
  window.dispatchEvent(new Event(CHANGED));
}

export function forgetOwnKey() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage there is nothing to forget.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(notify: () => void) {
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
}

export function useOwnKey(): OwnKey | null {
  // The text is compared, as parsing makes a new object every time.
  return parse(useSyncExternalStore(subscribe, read, () => null));
}
