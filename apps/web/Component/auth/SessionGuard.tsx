"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNotification } from "../notification/notification";
import { isProtected, takeEndReason, useToken } from "./session";

/** Keeps signed-out visitors away from pages that need an account. */
export function SessionGuard({ children }: { children: ReactNode }) {
  const token = useToken();
  const path = usePathname();
  const router = useRouter();
  const { addNotification } = useNotification();
  const needsAccount = isProtected(path);

  useEffect(() => {
    if (!needsAccount || token !== null) return;
    const reason = takeEndReason();
    if (reason === "signed-out") {
      router.replace("/");
      return;
    }
    if (reason === "expired")
      addNotification(
        "warning",
        "Your session has expired. Please log in again.",
      );
    router.replace(`/auth?login=true&next=${encodeURIComponent(path)}`);
  }, [needsAccount, token, path, router, addNotification]);

  if (needsAccount && !token)
    return <div className="min-h-dvh bg-[#111111]" aria-busy="true" />;
  return children;
}
