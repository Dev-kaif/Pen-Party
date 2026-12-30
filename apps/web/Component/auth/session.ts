"use client";

import { createAuthClient } from "better-auth/react";
import { BACKEND_URL } from "../Config";

/** The session itself is in a cookie that scripts cannot read. */
export const authClient = createAuthClient({ baseURL: BACKEND_URL });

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
  localStorage.removeItem("sketchwiz:ai-key");
  sessionStorage.removeItem("sketchwiz:ai-key");
  return true;
}

const PROTECTED = /^\/(Dashboard|canvas|join)(\/|$)/;

export function isProtected(path: string) {
  return PROTECTED.test(path);
}

/** Where to go after signing in. Only our own pages, never another site. */
export function returnPath(next: string | null) {
  return next && isProtected(next) ? next : "/Dashboard";
}
