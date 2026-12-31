import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AuthFrame } from "@/Component/auth/AuthShell";

/** Links from emails carry a secret, so their address goes nowhere else. */
export const metadata: Metadata = {
  title: "Log in or sign up",
  description: "Open your canvases, or create an account and start drawing.",
  referrer: "no-referrer",
  // The same page, whichever of its forms is open and wherever it leads next.
  alternates: { canonical: "/auth" },
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <AuthFrame>{children}</AuthFrame>;
}
