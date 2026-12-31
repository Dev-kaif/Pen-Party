"use client";

import { useSyncExternalStore } from "react";

const PHONE = "(max-width: 767px)";

function watch(changed: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

/**
 * Phones and larger screens get their own layouts, never a mix of the two.
 * Null on the server, which cannot know.
 */
export function useIsPhone() {
  return useSyncExternalStore(
    watch,
    () => window.matchMedia(PHONE).matches,
    () => null,
  );
}
