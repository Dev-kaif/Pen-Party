"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { useUser } from "../auth/session";

export function StartButton({ className }: { className?: string }) {
  const user = useUser();
  return (
    <Link
      href={user ? "/Dashboard" : "/auth"}
      className={cn("landing-button", className)}
    >
      {user ? "Open your canvases" : "Start a canvas for free"}
    </Link>
  );
}
