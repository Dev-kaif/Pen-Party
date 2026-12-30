"use client";

import { useRef, useState, type ComponentProps, type FormEvent } from "react";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { Button } from "../canvas-ui/controls";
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
  hint,
  children,
  ...props
}: ComponentProps<"input"> & {
  id: Field;
  label: string;
  problem: Problem | null;
  hint?: string;
}) {
  const failed = problem?.field === props.id;
  const note = failed ? problem.message : hint;
  return (
    <div>
      <label
        htmlFor={props.id}
        className="mb-1.5 block text-[13px] font-medium text-zinc-300"
      >
        {label}
      </label>
      <div className="relative">
        <input
          name={props.id}
          required
          aria-invalid={failed}
          aria-describedby={note ? `${props.id}-note` : undefined}
          // 16px on phones, or iOS zooms in on the field.
          className="canvas-field h-11 px-3.5! text-base! aria-invalid:border-red-400/70! sm:text-sm!"
          {...props}
        />
        {children}
      </div>
      {note && (
        <p
          id={`${props.id}-note`}
          role={failed ? "alert" : undefined}
          className={`mt-1.5 text-xs ${failed ? "text-red-300" : "text-zinc-500"}`}
        >
          {note}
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
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight text-white">
        {isLogin ? "Welcome back" : "Create your account"}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">
        {joining
          ? `Someone invited you to a canvas. ${isLogin ? "Log in" : "Sign up"} to join it.`
          : isLogin
            ? "Log in to get back to your canvases."
            : "Draw, plan and solve problems together on one canvas."}
      </p>
      <form
        ref={form}
        noValidate
        onSubmit={submit}
        onChange={() => problem && setProblem(null)}
        className="mt-8 flex flex-col gap-5"
      >
        {!isLogin && (
          <TextField
            id="name"
            label="Name"
            autoComplete="name"
            maxLength={50}
            hint="Shown to people you draw with."
            problem={problem}
          />
        )}
        <TextField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          problem={problem}
        />
        <TextField
          id="password"
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete={isLogin ? "current-password" : "new-password"}
          maxLength={128}
          hint={
            isLogin ? undefined : `At least ${PASSWORD_MIN_LENGTH} characters.`
          }
          problem={problem}
          style={{ paddingRight: 44 }}
        >
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="canvas-press absolute inset-y-1 right-1 flex w-9 items-center justify-center rounded-md text-zinc-500 hover:text-zinc-200"
            onClick={() => setShowPassword((shown) => !shown)}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </TextField>
        {problem && !problem.field && (
          <p
            role="alert"
            className="rounded-lg bg-red-400/10 px-3 py-2 text-[13px] text-red-200"
          >
            {problem.message}
          </p>
        )}
        <Button
          type="submit"
          tone="primary"
          disabled={busy}
          className="mt-1 h-11 text-sm"
        >
          {busy && <LoaderCircle size={16} className="animate-spin" />}
          {isLogin
            ? busy
              ? "Logging in…"
              : "Log in"
            : busy
              ? "Creating your account…"
              : "Create account"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-zinc-400">
        {isLogin ? "New to SketchWiz?" : "Already have an account?"}{" "}
        <button
          type="button"
          disabled={busy}
          onClick={onSwitch}
          className="canvas-press rounded font-medium text-indigo-300 hover:text-indigo-200"
        >
          {isLogin ? "Create an account" : "Log in"}
        </button>
      </p>
    </div>
  );
}
