"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { Fold } from "../Fold";

export const PASSWORD_MIN_LENGTH = 8;
export const isEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text);

export type Field = "name" | "email" | "password";
export type Problem = { field?: Field; message: string };
export type AuthError = {
  code?: string;
  status: number;
  message?: string;
  seconds?: number;
};

/** "in 40 seconds", "in 3 hours" */
export function inTime(seconds: number) {
  const [amount, unit] =
    seconds < 90
      ? [seconds, "second"]
      : seconds < 5400
        ? [Math.ceil(seconds / 60), "minute"]
        : [Math.ceil(seconds / 3600), "hour"];
  return `in ${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

/** Turns what the server says into something that helps. */
export function explain(error: AuthError): Problem {
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return { field: "password", message: "Wrong email or password." };
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return {
        field: "email",
        message: "This email already has an account. Log in instead.",
      };
    case "INVALID_EMAIL":
      return { field: "email", message: "Enter a valid email address." };
    case "INVALID_NAME":
      return { field: "name", message: `${error.message}.` };
    case "TOO_MANY_EMAILS":
      return {
        message: `Too many emails were asked for. Try again ${inTime(error.seconds ?? 60)}.`,
      };
  }
  if (!error.status)
    return { message: "Pen Party could not be reached. Try again." };
  if (error.status === 429)
    return { message: "Too many attempts. Wait a minute and try again." };
  return { message: "Something went wrong. Try again." };
}

/** The last value there was, so that a text can still be read as it leaves. */
function useLast<T>(value: T | undefined) {
  const [last, setLast] = useState(value);
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}

export function TextField({
  label,
  problem,
  children,
  ...props
}: ComponentProps<"input"> & {
  id: Field;
  label: string;
  problem: Problem | null;
}) {
  const failed = problem?.field === props.id;
  const message = useLast(failed ? problem.message : undefined);
  return (
    <div>
      <label
        htmlFor={props.id}
        className="mb-[calc(4px+5*var(--roomy))] block text-[17px] leading-5 font-bold"
      >
        {label}
      </label>
      <div className="auth-input relative">
        <input
          name={props.id}
          required
          aria-invalid={failed}
          aria-describedby={failed ? `${props.id}-note` : undefined}
          className="auth-field"
          {...props}
        />
        {children}
      </div>
      <Fold open={failed}>
        <p
          id={`${props.id}-note`}
          role="alert"
          className="pt-2 text-[15px] font-medium text-(--error)"
        >
          {message}
        </p>
      </Fold>
    </div>
  );
}

export function PasswordField({
  isNew,
  ...props
}: Omit<ComponentProps<typeof TextField>, "id" | "children"> & {
  /** Whether it is being chosen, rather than remembered. */
  isNew: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      id="password"
      type={shown ? "text" : "password"}
      placeholder={
        isNew ? `${PASSWORD_MIN_LENGTH} characters or more` : undefined
      }
      autoComplete={isNew ? "new-password" : "current-password"}
      maxLength={128}
      style={{ paddingRight: 80 }}
      {...props}
    >
      <button
        type="button"
        aria-label={shown ? "Hide password" : "Show password"}
        className="absolute inset-y-[3px] right-[3px] auth-press cursor-pointer px-3 text-[17px] font-bold"
        onClick={() => setShown((current) => !current)}
      >
        {shown ? "Hide" : "Show"}
      </button>
    </TextField>
  );
}

/** A problem that does not belong to one field. */
export function FormProblem({ problem }: { problem: Problem | null }) {
  const general = problem && !problem.field ? problem.message : undefined;
  const message = useLast(general);
  return (
    <Fold open={!!general} className="-mb-(--gap)">
      <p
        role="alert"
        className="mb-(--gap) border-3 border-(--error) px-4 py-2 text-[15px] font-medium text-(--error)"
      >
        {message}
      </p>
    </Fold>
  );
}

export function SubmitButton({
  busy,
  children,
  ...props
}: ComponentProps<"button"> & { busy: boolean; children: string }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="landing-button -mt-0.5 h-[calc(48px+14*var(--roomy))]! w-full cursor-pointer justify-center gap-2 bg-(--ink) text-(--paper) disabled:cursor-wait disabled:opacity-70"
      {...props}
    >
      {busy && (
        <LoaderCircle
          size={20}
          className="animate-spin [animation-duration:600ms]"
        />
      )}
      <span key={children} className="auth-swap">
        {children}
      </span>
    </button>
  );
}

export const authLink =
  "auth-switch cursor-pointer px-1 -mx-1 font-bold underline decoration-2 underline-offset-[5px]";

/** For what few people need. */
export const authQuietLink =
  "auth-switch cursor-pointer px-1 -mx-1 underline underline-offset-4";

/** A title that fits on one line, however narrow the screen is. */
export function AuthTitle({ children }: { children: string }) {
  // The width of a letter in this font is a little over half its height.
  const letters = Math.max(12, children.length);
  return (
    <h1
      className="leading-none font-bold tracking-[-0.062em] whitespace-nowrap"
      style={{
        fontSize: `clamp(24px, calc((100vw - 90px) / ${(letters * 0.552).toFixed(2)}), min(${Math.floor(732 / letters)}px, 40px + 24 * var(--roomy)))`,
      }}
    >
      <span key={children} className="auth-swap">
        {children}
      </span>
    </h1>
  );
}

export function AuthText({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-[17px] leading-6">{children}</p>;
}
