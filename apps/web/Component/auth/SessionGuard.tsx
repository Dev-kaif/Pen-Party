"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Button } from "../canvas-ui/controls";
import { useNotification } from "../notification/notification";
import {
  authClient,
  checkSession,
  isProtected,
  takeSignedOut,
  useUser,
} from "./session";

const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** Keeps signed-out visitors away from pages that need an account. */
export function SessionGuard({ children }: { children: ReactNode }) {
  const { data, error } = authClient.useSession();
  const user = useUser();
  const path = usePathname();
  const router = useRouter();
  const { addNotification } = useNotification();
  const needsAccount = isProtected(path);
  const wasSignedIn = useRef(false);

  // Tokens were kept here before logins moved to cookies.
  useEffect(() => localStorage.removeItem("authorization"), []);

  // Notices the end of a session even on a page that is left alone.
  const expiresAt = data && new Date(data.session.expiresAt).getTime();
  useEffect(() => {
    if (!expiresAt) return;
    const timer = setTimeout(
      () => void checkSession(),
      Math.min(MAX_TIMEOUT_MS, Math.max(1000, expiresAt - Date.now() + 500)),
    );
    return () => clearTimeout(timer);
  }, [expiresAt]);

  useEffect(() => {
    if (user) wasSignedIn.current = true;
    if (user !== null) return;
    const hadSession = wasSignedIn.current;
    wasSignedIn.current = false;
    const signedOutHere = takeSignedOut();
    if (!needsAccount) return;
    if (signedOutHere) {
      router.replace("/");
      return;
    }
    if (hadSession)
      addNotification("warning", "You are signed out. Please log in again.");
    router.replace(`/auth?login=true&next=${encodeURIComponent(path)}`);
  }, [needsAccount, user, path, router, addNotification]);

  if (!needsAccount || user) return children;
  return (
    <main
      aria-busy={!error}
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#0d0d12] px-6 text-center text-sm text-zinc-400"
    >
      {error ? (
        <>
          <p>Pen Party could not be reached. Check your connection.</p>
          <Button onClick={() => void checkSession()}>Try again</Button>
        </>
      ) : (
        <LoaderCircle
          aria-label="Loading"
          size={20}
          className="animate-spin text-zinc-600"
        />
      )}
    </main>
  );
}
