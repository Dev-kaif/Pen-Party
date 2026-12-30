"use client";

import { useSyncExternalStore } from "react";

const TOKEN_KEY = "authorization";
const CHANGED = "session:changed";
/** Older tokens carry no expiry; the server accepts them for seven days. */
const LEGACY_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

type Session = { token: string; userId: number; expiresAt: number };

/** Reads the token's claims. Only the server can tell whether it is genuine. */
function parse(token: string | null): Session | null {
  try {
    const payload = token!.split(".")[1]!;
    const { id, exp, iat } = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    );
    const expiresAt = Number(exp ?? iat + LEGACY_LIFETIME_SECONDS) * 1000;
    if (!Number.isSafeInteger(id) || !Number.isFinite(expiresAt)) return null;
    return { token: token!, userId: id, expiresAt };
  } catch {
    return null;
  }
}

function stored() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function currentSession() {
  const session = parse(stored());
  return session && session.expiresAt > Date.now() ? session : null;
}

/** The saved token, or null when it is missing, malformed or expired. */
export function getToken() {
  return currentSession()?.token ?? null;
}

export function getUserId() {
  return currentSession()?.userId ?? null;
}

let endReason: "signed-out" | "expired" | null = null;

function changed() {
  window.dispatchEvent(new Event(CHANGED));
}

export function signIn(token: string) {
  endReason = null;
  localStorage.setItem(TOKEN_KEY, token);
  changed();
}

export function signOut() {
  endReason = "signed-out";
  localStorage.removeItem(TOKEN_KEY);
  // The next person on this browser must not use this one's AI key.
  localStorage.removeItem("sketchwiz:ai-key");
  sessionStorage.removeItem("sketchwiz:ai-key");
  changed();
}

/** Call when a server refuses a token. Ignored if a newer one replaced it. */
export function rejectToken(token: string) {
  if (stored() !== token) return;
  endReason = "expired";
  localStorage.removeItem(TOKEN_KEY);
  changed();
}

/** Why there is no session, clearing any expired token left behind. */
export function takeEndReason() {
  const reason = endReason ?? (stored() ? "expired" : null);
  endReason = null;
  if (stored() && !getToken()) localStorage.removeItem(TOKEN_KEY);
  return reason;
}

function subscribe(notify: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    clearTimeout(timer);
    const session = currentSession();
    if (session)
      timer = setTimeout(
        update,
        Math.min(MAX_TIMEOUT_MS, session.expiresAt - Date.now() + 50),
      );
    notify();
  };
  update();
  // `storage` covers other tabs. Timers pause while a computer sleeps, so the
  // expiry is checked again when someone comes back to the page.
  window.addEventListener(CHANGED, update);
  window.addEventListener("storage", update);
  window.addEventListener("focus", update);
  document.addEventListener("visibilitychange", update);
  return () => {
    clearTimeout(timer);
    window.removeEventListener(CHANGED, update);
    window.removeEventListener("storage", update);
    window.removeEventListener("focus", update);
    document.removeEventListener("visibilitychange", update);
  };
}

/** The valid token, null when signed out, undefined before the page hydrates. */
export function useToken(): string | null | undefined {
  return useSyncExternalStore<string | null | undefined>(
    subscribe,
    getToken,
    () => undefined,
  );
}

const PROTECTED = /^\/(Dashboard|canvas|join)(\/|$)/;

export function isProtected(path: string) {
  return PROTECTED.test(path);
}

/** Where to go after signing in. Only our own pages, never another site. */
export function returnPath(next: string | null) {
  return next && isProtected(next) ? next : "/Dashboard";
}
