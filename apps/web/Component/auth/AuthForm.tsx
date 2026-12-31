"use client";

import { useRef, useState, type ComponentProps, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { authClient } from "./session";

const PASSWORD_MIN_LENGTH = 8;

type Field = "name" | "email" | "password";
type Problem = { field?: Field; message: string };

/** Turns what the server says into something that helps. */
function explain(error: {
  code?: string;
  status: number;
  message?: string;
}): Problem {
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
  }
  if (error.status === 429)
    return { message: "Too many attempts. Wait a minute and try again." };
  return { message: "Something went wrong. Try again." };
}

function TextField({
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
  return (
    <div>
      <label
        htmlFor={props.id}
        className="mb-[9px] block text-[17px] leading-5 font-bold"
      >
        {label}
      </label>
      <div className="relative">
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
      {failed && (
        <p
          id={`${props.id}-note`}
          role="alert"
          className="mt-2 text-[15px] font-medium text-(--error)"
        >
          {problem.message}
        </p>
      )}
    </div>
  );
}

export function AuthForm({
  mode,
  joining,
  onSwitch,
}: {
  mode: "login" | "signup";
  /** Whether an invite link brought them here. */
  joining: boolean;
  onSwitch: () => void;
}) {
  const isLogin = mode === "login";
  const form = useRef<HTMLFormElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const fail = (next: Problem) => {
    setProblem(next);
    if (next.field)
      form.current?.querySelector<HTMLInputElement>(`#${next.field}`)?.focus();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const text = (field: Field) => String(values.get(field) ?? "");
    const name = text("name").trim();
    const email = text("email").trim();
    const password = text("password");
    if (!isLogin && !name)
      return fail({ field: "name", message: "Enter your name." });
    if (!/^\S+@\S+\.\S+$/.test(email))
      return fail({ field: "email", message: "Enter a valid email address." });
    if (!password)
      return fail({ field: "password", message: "Enter your password." });
    if (!isLogin && password.length < PASSWORD_MIN_LENGTH)
      return fail({
        field: "password",
        message: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
      });
    setBusy(true);
    setProblem(null);
    // A new account is logged in right away. The page then moves on by itself.
    const { error } = await (
      isLogin
        ? authClient.signIn.email({ email, password })
        : authClient.signUp.email({ name, email, password })
    ).catch(() => ({ error: { status: 0, code: undefined } }));
    if (!error) return;
    setBusy(false);
    fail(
      error.status
        ? explain(error)
        : { message: "SketchWiz could not be reached. Try again." },
    );
  };

  return (
    <div className="border-3 border-(--ink) bg-(--paper) px-[22px] pt-6 pb-[26px] md:px-9 md:pt-8 md:pb-[29px]">
      <h1 className="text-[clamp(32px,calc((100vw-90px)/6.62),61px)] leading-none font-bold tracking-[-0.062em] whitespace-nowrap">
        {isLogin ? "Welcome back" : "Pick up a pen"}
      </h1>
      {joining && (
        <p className="mt-4 text-[17px] leading-6">
          Someone invited you to a canvas. {isLogin ? "Log in" : "Sign up"} to
          join it.
        </p>
      )}
      <form
        ref={form}
        noValidate
        onSubmit={submit}
        onChange={() => problem && setProblem(null)}
        className="mt-7 flex flex-col gap-5 md:mt-[25px]"
      >
        {!isLogin && (
          <TextField
            id="name"
            label="Your name"
            placeholder="Kaif"
            autoComplete="name"
            maxLength={50}
            problem={problem}
          />
        )}
        <TextField
          id="email"
          label="Email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          problem={problem}
        />
        <TextField
          id="password"
          label="Password"
          type={showPassword ? "text" : "password"}
          placeholder={
            isLogin ? undefined : `${PASSWORD_MIN_LENGTH} characters or more`
          }
          autoComplete={isLogin ? "current-password" : "new-password"}
          maxLength={128}
          problem={problem}
          style={{ paddingRight: 80 }}
        >
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-[3px] right-[3px] cursor-pointer px-3 text-[17px] font-bold"
            onClick={() => setShowPassword((shown) => !shown)}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </TextField>
        {problem && !problem.field && (
          <p
            role="alert"
            className="border-3 border-(--error) px-4 py-2 text-[15px] font-medium text-(--error)"
          >
            {problem.message}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="landing-button -mt-0.5 h-[62px]! cursor-pointer justify-center gap-2 bg-(--ink) text-(--paper) disabled:cursor-wait disabled:opacity-70"
        >
          {busy && <LoaderCircle size={20} className="animate-spin" />}
          {isLogin
            ? busy
              ? "Logging in…"
              : "Log in"
            : busy
              ? "Creating your account…"
              : "Create account"}
        </button>
      </form>
      <p className="mt-[22px] text-[17px] leading-6">
        {isLogin ? "New here?" : "Already have an account?"}{" "}
        <button
          type="button"
          disabled={busy}
          onClick={onSwitch}
          className="cursor-pointer font-bold underline decoration-2 underline-offset-[5px]"
        >
          {isLogin ? "Create an account" : "Log in"}
        </button>
      </p>
    </div>
  );
}
