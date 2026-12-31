"use client";

import { useSyncExternalStore } from "react";
import { createAuthClient } from "better-auth/react";
import { BACKEND_URL } from "../Config";
import type { AuthError } from "./fields";

/** The session itself is in a cookie that scripts cannot read. */
export const authClient = createAuthClient({ baseURL: BACKEND_URL });

/** An answer of the client, where not reaching the server is an error too. */
export async function settled<T>(
  answer: Promise<{ data: T | null; error: AuthError | null }>,
): Promise<{ data: T | null; error: AuthError | null }> {
  return answer.catch(() => ({ data: null, error: { status: 0 } }));
}

/** A page of ours in full, for links that come from somewhere else. */
export const ourAddress = (path: string) =>
  new URL(path, window.location.origin).href;

type AuthFeatures = { email: boolean; google: boolean };
/** Expected until the server says otherwise, so that nothing jumps in. */
const ALL_FEATURES: AuthFeatures = { email: true, google: true };
let features = ALL_FEATURES;
let asked = false;

function watchFeatures(onChange: () => void) {
  if (!asked) {
    asked = true;
    fetch(`${BACKEND_URL}/api/auth-features`)
      .then(async (response) => {
        if (!response.ok) throw new Error("No answer");
        features = (await response.json()) as AuthFeatures;
        onChange();
      })
      .catch(() => {
        asked = false;
      });
  }
  return () => {};
}

/** Which ways to log in and which emails the server is set up for. */
export const useAuthFeatures = () =>
  useSyncExternalStore(
    watchFeatures,
    () => features,
    () => ALL_FEATURES,
  );

const sessionStore = authClient.$store.atoms.session!;

/** The user, null when signed out, undefined while that is not known yet. */
export function useUser() {
  const { data, isPending, error } = authClient.useSession();
  if (data) return data.user;
  return isPending || error ? undefined : null;
}

/** For code outside of React, on pages that need an account. */
export function getUserId() {
  const id = Number(sessionStore.get().data?.user.id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Asks the server whether the session still counts. */
export async function checkSession() {
  await sessionStore.get().refetch();
  // Logging in makes the client ask as well, which cancels the question above.
  if (sessionStore.get().isRefetching)
    await new Promise<void>((resolve) => {
      const stop = sessionStore.listen(({ isRefetching }) => {
        if (isRefetching) return;
        stop();
        resolve();
      });
    });
  return getUserId() !== null;
}

let signedOutHere = false;

/** Whether the person just logged out in this tab. Forgets it when asked. */
export function takeSignedOut() {
  const result = signedOutHere;
  signedOutHere = false;
  return result;
}

/** Returns false if the server did not end the session. */
export async function signOut() {
  signedOutHere = true;
  const { error } = await authClient
    .signOut()
    .catch(() => ({ error: true as const }));
  if (error) {
    signedOutHere = false;
    return false;
  }
  // The next person on this browser must not use this one's AI key.
  localStorage.removeItem("penparty:ai-key");
  sessionStorage.removeItem("penparty:ai-key");
  return true;
}

const PROTECTED = /^\/(Dashboard|account|canvas|join)(\/|$)/;

export function isProtected(path: string) {
  return PROTECTED.test(path);
}

/** Where to go after signing in. Only our own pages, never another site. */
export function returnPath(next: string | null) {
  return next && isProtected(next) ? next : "/Dashboard";
}
