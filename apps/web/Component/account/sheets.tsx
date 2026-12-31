"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PASSWORD_MIN_LENGTH } from "../auth/fields";
import { Sheet, type SheetProps } from "../dashboard/dialogs";
import { roomsQuery } from "../rooms/queries";
import type { Account } from "./api";
import { PasswordInput, TextInput } from "./parts";
import type { AccountBoard } from "./useAccount";

type Props = SheetProps & { board: AccountBoard };

function Label({
  htmlFor,
  children,
}: {
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="mb-2 block text-[17px] font-bold">
      {children}
    </label>
  );
}

/**
 * Google can only go once there is a password. Both are saved in one step, so
 * whoever closes this, or loses the connection, still logs in with Google.
 */
export function ReplaceGoogleSheet({
  board,
  email,
  ...sheet
}: Props & { email: string }) {
  const [problem, setProblem] = useState<{ next?: string; repeat?: string }>(
    {},
  );
  const busy = board.busy === "replace";
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const password = String(values.get("password"));
    if (password.length < PASSWORD_MIN_LENGTH)
      return setProblem({
        next: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
      });
    if (password !== values.get("again"))
      return setProblem({ repeat: "The two passwords are not the same." });
    const failed = await board.replaceGoogle(password);
    if (failed === null) sheet.onClose();
    else setProblem({ next: failed });
  };
  return (
    <Sheet
      title="First, set a password"
      {...sheet}
      // Not halfway through saving it.
      onClose={() => !busy && sheet.onClose()}
    >
      <form
        noValidate
        onSubmit={submit}
        onChange={() => setProblem({})}
        className="flex flex-col gap-4"
      >
        <p className="text-[17px] leading-6">
          Without Google you log in with{" "}
          <strong className="wrap-anywhere">{email}</strong> and a password.
          Google stays connected until it is set.
        </p>
        <input
          hidden
          readOnly
          type="email"
          autoComplete="username"
          value={email}
        />
        <div>
          <Label htmlFor="first-password">New password</Label>
          <PasswordInput
            isNew
            autoFocus
            id="first-password"
            name="password"
            placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
            problem={problem.next}
          />
        </div>
        <div>
          <Label htmlFor="first-password-again">Repeat it</Label>
          <PasswordInput
            isNew
            id="first-password-again"
            name="again"
            problem={problem.repeat}
          />
        </div>
        <Button
          type="submit"
          size="lg"
          disabled={busy}
          className="mt-1 text-[17px] min-[400px]:text-lg"
        >
          {busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}
          Set password and disconnect
        </Button>
      </form>
    </Sheet>
  );
}

export function DeleteSheet({
  board,
  account,
  ...sheet
}: Props & { account: Account }) {
  const [problem, setProblem] = useState<string>();
  const busy = board.busy === "delete";
  const { data: rooms } = useQuery({ ...roomsQuery, enabled: sheet.open });
  const own = rooms?.filter(({ role }) => role === "OWNER") ?? [];
  const shared = own.filter(({ members }) => members.length > 1).length;
  const canvases = !own.length
    ? "Your account"
    : `Your account and your ${own.length === 1 ? "canvas" : `${own.length} canvases`}`;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const proof = String(new FormData(event.currentTarget).get("proof"));
    if (!proof)
      return setProblem(
        account.hasPassword ? "Enter your password." : "Enter your email.",
      );
    const failed = await board.deleteAccount(proof);
    if (failed) setProblem(failed);
  };
  return (
    <Sheet
      title="Delete account"
      {...sheet}
      onClose={() => !busy && sheet.onClose()}
    >
      <form
        noValidate
        onSubmit={submit}
        onChange={() => setProblem(undefined)}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-2 text-[17px] leading-6">
          <p>
            {canvases} will be gone for good
            {shared > 0 && ", also for the people you share with"}.
          </p>
          <p className="text-(--hint)">
            What you drew in other people&apos;s canvases stays there. Your chat
            messages do not.
          </p>
        </div>
        <div>
          <Label htmlFor="proof">
            {account.hasPassword ? (
              "Your password"
            ) : (
              <span className="wrap-anywhere">
                Type {account.email} to confirm
              </span>
            )}
          </Label>
          {account.hasPassword ? (
            <PasswordInput id="proof" name="proof" problem={problem} />
          ) : (
            <TextInput
              id="proof"
              name="proof"
              type="email"
              autoComplete="off"
              problem={problem}
            />
          )}
        </div>
        <Button
          type="submit"
          size="lg"
          disabled={busy}
          className="mt-1 bg-(--danger)"
        >
          {busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}
          Delete my account
        </Button>
      </form>
    </Sheet>
  );
}
