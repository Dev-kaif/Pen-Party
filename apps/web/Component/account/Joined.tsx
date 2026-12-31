import type { AccountBoard } from "./useAccount";

export const menuLink = { href: "/Dashboard", label: "Your canvases" };

export function Joined({
  board: { user },
  className,
}: {
  board: AccountBoard;
  className?: string;
}) {
  if (!user) return null;
  const joined = new Date(user.createdAt).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
  return (
    <p className={className}>
      {user.email} · Joined {joined}
    </p>
  );
}
