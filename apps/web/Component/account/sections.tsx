"use client";

import { useRef, useState, type FormEvent } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { PASSWORD_MIN_LENGTH } from "../auth/fields";
import { GoogleLogo } from "../auth/GoogleButton";
import { dayName, timeAgo } from "../dashboard/format";
import { describeDevice } from "./device";
import type { Account, Session } from "./api";
import {
  Badge,
  Card,
  PasswordInput,
  Row,
  SmallButton,
  TextInput,
} from "./parts";
import { DeleteSheet, ReplaceGoogleSheet } from "./sheets";
import type { AccountBoard } from "./useAccount";

type SectionProps = { board: AccountBoard; account: Account };

function Profile({ board, account }: SectionProps) {
  return (
    <Card title="Profile" place={1}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void board.saveName();
        }}
      >
        <Row first label="Display name" htmlFor="display-name">
          <TextInput
            id="display-name"
            autoComplete="name"
            maxLength={50}
            value={board.name}
            problem={board.nameProblem}
            onChange={(event) => board.setName(event.target.value)}
          />
        </Row>
      </form>
      <Row label="Email">
        <div className="flex items-center justify-between gap-3 md:min-h-12">
          <span className="min-w-0 text-[17px] wrap-anywhere">
            {account.email}
          </span>
          <Badge quiet={!account.emailVerified}>
            {account.emailVerified ? "Verified" : "Not confirmed"}
          </Badge>
        </div>
      </Row>
    </Card>
  );
}

type Problems = { current?: string; next?: string; repeat?: string };

function Password({ board, account }: SectionProps) {
  const { hasPassword } = account;
  const form = useRef<HTMLFormElement>(null);
  const [problems, setProblems] = useState<Problems>({});
  const fail = (field: keyof Problems, message: string) => {
    setProblems({ [field]: message });
    form.current?.querySelector<HTMLInputElement>(`#${field}`)?.focus();
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (field: keyof Problems) => String(values.get(field) ?? "");
    if (hasPassword && !text("current"))
      return fail("current", "Enter your current password.");
    if (text("next").length < PASSWORD_MIN_LENGTH)
      return fail("next", `Use at least ${PASSWORD_MIN_LENGTH} characters.`);
    if (text("next") !== text("repeat"))
      return fail("repeat", "The two passwords are not the same.");
    setProblems({});
    const problem = await board.changePassword(text("current"), text("next"));
    if (problem) fail(problem.field, problem.message);
    else form.current?.reset();
  };
  const field = (name: keyof Problems) => ({
    id: name,
    name,
    problem: problems[name],
    onChange: () => problems[name] && setProblems({}),
  });
  return (
    <Card title="Password" place={2}>
      <form ref={form} noValidate onSubmit={submit}>
        {/* Tells password managers whose password this is. */}
        <input
          hidden
          readOnly
          type="email"
          autoComplete="username"
          value={account.email}
        />
        {hasPassword ? (
          <Row first label="Current" htmlFor="current">
            <PasswordInput {...field("current")} />
          </Row>
        ) : (
          <p className="mb-5 text-[17px] leading-6">
            You log in with Google. Set a password to have a second way in.
          </p>
        )}
        <Row first={!hasPassword} label="New" htmlFor="next">
          <PasswordInput
            isNew
            placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
            {...field("next")}
          />
        </Row>
        <Row label="Confirm" htmlFor="repeat">
          <PasswordInput
            isNew
            placeholder="Repeat new password"
            {...field("repeat")}
          />
        </Row>
        <div className="mt-5 flex justify-end">
          <SmallButton
            large
            type="submit"
            busy={board.busy === "password"}
            className="max-md:w-full"
          >
            {hasPassword ? "Update password" : "Set password"}
          </SmallButton>
        </div>
      </form>
    </Card>
  );
}

function Connected({ board, account }: SectionProps) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const { google, hasPassword } = account;
  if (!google && !board.canUseGoogle) return null;
  return (
    <Card title="Connected accounts" place={3}>
      <div className="flex min-h-[70px] flex-wrap items-center gap-x-4 gap-y-3 border-2 border-(--ink) px-4 py-3 md:px-5">
        <span className="flex flex-1 items-center gap-3 text-[17px] font-bold">
          <GoogleLogo />
          Google
        </span>
        {google && <Badge>Connected</Badge>}
        <SmallButton
          danger={google}
          busy={board.busy === "google"}
          className="max-md:w-full"
          onClick={() => {
            if (!google) return void board.connectGoogle();
            if (hasPassword) return void board.disconnectGoogle();
            setCount(count + 1);
            setOpen(true);
          }}
        >
          {google ? "Disconnect" : "Connect"}
        </SmallButton>
      </div>
      <ReplaceGoogleSheet
        key={count}
        open={open}
        board={board}
        email={account.email}
        onClose={() => setOpen(false)}
      />
    </Card>
  );
}

function SessionRow({
  session,
  board,
  first,
}: {
  session: Session;
  board: AccountBoard;
  first: boolean;
}) {
  const { name, handheld } = describeDevice(session.userAgent);
  const { createdAt } = session;
  const isRecent = Date.now() - Date.parse(createdAt) < 24 * 60 * 60_000;
  const when = isRecent ? timeAgo(createdAt) : dayName(createdAt);
  const Icon = handheld ? Smartphone : Monitor;
  return (
    <li
      className={`flex items-center gap-3.5 ${first ? "" : "mt-4 border-t-2 border-dashed border-(--faint) pt-4"}`}
    >
      <span className="flex size-11 shrink-0 items-center justify-center border-2 border-(--ink)">
        <Icon aria-hidden size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-bold">{name}</span>
        <span className="block truncate text-[15px] text-(--hint)">
          Logged in {when}
        </span>
      </span>
      {session.current ? (
        <Badge>This device</Badge>
      ) : (
        <SmallButton
          aria-label={`Log out ${name}`}
          busy={board.busy === `session ${session.id}`}
          onClick={() => void board.endSession(session)}
        >
          Log out
        </SmallButton>
      )}
    </li>
  );
}

function Sessions({ board, account: { sessions } }: SectionProps) {
  return (
    <Card
      title="Active sessions"
      place={4}
      action={
        sessions.length > 1 && (
          <SmallButton
            danger
            busy={board.busy === "sessions"}
            onClick={() => void board.endOtherSessions()}
          >
            Log out all others
          </SmallButton>
        )
      }
    >
      <ul>
        {sessions.map((session, i) => (
          <SessionRow
            key={session.id}
            session={session}
            board={board}
            first={!i}
          />
        ))}
      </ul>
    </Card>
  );
}

function Danger({ board, account }: SectionProps) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  return (
    <Card danger title="Danger zone" place={5}>
      <div className="flex gap-x-8 gap-y-4 max-md:flex-col md:items-center">
        <div className="flex-1">
          <h3 className="text-[17px] font-bold">Delete account</h3>
          <p className="mt-0.5 text-[15px] leading-[22px] text-(--hint)">
            Permanently delete your account and all canvases. This cannot be
            undone.
          </p>
        </div>
        <SmallButton
          danger
          large
          onClick={() => {
            setCount(count + 1);
            setOpen(true);
          }}
        >
          Delete account
        </SmallButton>
      </div>
      <DeleteSheet
        key={count}
        open={open}
        board={board}
        account={account}
        onClose={() => setOpen(false)}
      />
    </Card>
  );
}

/** All boxes, or what is there instead while they load. */
export function Sections({ board }: { board: AccountBoard }) {
  const { account } = board;
  if (board.failed)
    return (
      <div className="px-5 py-6 md:px-0">
        <p>Your account could not be loaded.</p>
        <button
          type="button"
          onClick={board.retry}
          className="mt-3 cursor-pointer font-bold underline underline-offset-4"
        >
          Try again
        </button>
      </div>
    );
  if (!account)
    return (
      <div role="status" aria-label="Loading your account" className="contents">
        {[240, 400, 190].map((height) => (
          <Skeleton key={height} className="w-full" style={{ height }} />
        ))}
      </div>
    );
  const props = { board, account };
  return (
    <>
      <Profile {...props} />
      <Password {...props} />
      <Connected {...props} />
      <Sessions {...props} />
      <Danger {...props} />
    </>
  );
}
