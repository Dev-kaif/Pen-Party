import type { Metadata } from "next";
import type { ReactNode } from "react";
import { sharedAs } from "@/lib/site";

const title = "You’re invited to a canvas";
const description = "Open the link to draw together live on Pen Party.";

/** Invites are sent around, so this is what most people see of them first. */
export const metadata: Metadata = {
  title,
  description,
  ...sharedAs(title, description),
};

export default function JoinLayout({ children }: { children: ReactNode }) {
  return children;
}
