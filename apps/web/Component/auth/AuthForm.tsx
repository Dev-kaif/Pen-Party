"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Fold } from "../Fold";
import type { SentEmail } from "./CheckEmail";
import {
  authLink,
  authQuietLink,
  AuthText,
  AuthTitle,
  explain,
  FormProblem,
  isEmail,
  PASSWORD_MIN_LENGTH,
  PasswordField,
  SubmitButton,
  TextField,
  type AuthError,
  type Field,
  type Problem,
} from "./fields";
import { GoogleButton } from "./GoogleButton";
import {
  authClient,
  ourAddress,
  returnPath,
  settled,
  useAuthFeatures,
} from "./session";

/** Why Google sent someone back. */
function googleProblem(error: string | null): Problem | null {
  if (!error || error === "access_denied") return null;
  return {
    message:
      error === "account_not_linked"
        ? "This email signed up with a password, but was never confirmed. Choose “Forgot your password?” to make the account yours."
        : "Logging in with Google did not work. Try again.",
  };
}

export function AuthForm({
  mode,
  next,
  googleError,
  onSwitch,
  onSent,
}: {
  mode: "login" | "signup";
  /** The page that asked for an account. */
  next: string | null;
  googleError: string | null;
  onSwitch: () => void;
  /** The email has to be confirmed before anything else. */
  onSent: (sent: SentEmail) => void;
}) {
  const isLogin = mode === "login";
  const features = useAuthFeatures();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState<"form" | "google" | null>(null);
  const [problem, setProblem] = useState(() => googleProblem(googleError));

  // The email stays when changing between the two. Errors and passwords do not.
  const [shownMode, setShownMode] = useState(mode);
  if (shownMode !== mode) {
    setShownMode(mode);
    setProblem(null);
  }

  const fail = (reason: Problem) => {
    setBusy(null);
    setProblem(reason);
    if (reason.field)
      form.current
        ?.querySelector<HTMLInputElement>(`#${reason.field}`)
        ?.focus();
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
    if (!isEmail(email))
      return fail({ field: "email", message: "Enter a valid email address." });
    if (!password)
      return fail({ field: "password", message: "Enter your password." });
    if (!isLogin && password.length < PASSWORD_MIN_LENGTH)
      return fail({
        field: "password",
        message: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
      });
    setBusy("form");
    setProblem(null);
    const callbackURL = ourAddress(returnPath(next));
    if (isLogin) {
      const { error } = await settled(
        authClient.signIn.email({ email, password }),
      );
      // The page moves on by itself once there is a session.
      if (!error) return;
      if (error.code !== "EMAIL_NOT_VERIFIED") return fail(explain(error));
      const sent = await settled(
        authClient.sendVerificationEmail({ email, callbackURL }),
      );
      return onSent({ email, error: sent.error });
    }
    const { data, error } = await settled(
      authClient.signUp.email({ name, email, password, callbackURL }),
    );
    if (error) return fail(explain(error));
    if (!data?.token) onSent({ email });
  };

  const withGoogle = async () => {
    setBusy("google");
    setProblem(null);
    const back = new URLSearchParams({ login: "true" });
    if (next) back.set("next", next);
    // Leaves for Google when it works.
    const { error } = await settled(
      authClient.signIn.social({
        provider: "google",
        callbackURL: ourAddress(returnPath(next)),
        errorCallbackURL: ourAddress(`/auth?${back}`),
      }),
    );
    if (error) fail(explain(error as AuthError));
  };

  return (
    <>
      <AuthTitle>{isLogin ? "Welcome back" : "Pick up a pen"}</AuthTitle>
      {next?.startsWith("/join/") && (
        <AuthText>
          Someone invited you to a canvas. {isLogin ? "Log in" : "Sign up"} to
          join it.
        </AuthText>
      )}
      <form
        ref={form}
        noValidate
        onSubmit={submit}
        onChange={() => problem && setProblem(null)}
        className="mt-[calc(11px+14*var(--roomy))] flex flex-col gap-(--gap)"
      >
        <Fold open={!isLogin} className="-mb-(--gap)">
          <div className="pb-(--gap)">
            <TextField
              id="name"
              label="Your name"
              placeholder="Kaif"
              autoComplete="name"
              maxLength={50}
              disabled={isLogin}
              problem={problem}
            />
          </div>
        </Fold>
        <TextField
          id="email"
          label="Email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          problem={problem}
        />
        <div>
          <PasswordField
            key={mode}
            label="Password"
            isNew={!isLogin}
            problem={problem}
          />
          <Fold open={isLogin && features.email}>
            <p className="pt-2 text-right text-[16px] leading-[23px]">
              <Link
                href="/auth/forgot"
                className={`${authQuietLink} text-(--hint)`}
              >
                Forgot your password?
              </Link>
            </p>
          </Fold>
        </div>
        <FormProblem problem={problem} />
        <SubmitButton busy={busy === "form"}>
          {isLogin
            ? busy === "form"
              ? "Logging in…"
              : "Log in"
            : busy === "form"
              ? "Creating your account…"
              : "Create account"}
        </SubmitButton>
      </form>
      {features.google && (
        <div>
          <p className="auth-or">or</p>
          <GoogleButton busy={!!busy} onClick={withGoogle} />
        </div>
      )}
      <p className="mt-[calc(12px+10*var(--roomy))] text-[17px] leading-6">
        {isLogin ? "New here?" : "Already have an account?"}{" "}
        <button
          type="button"
          disabled={!!busy}
          onClick={onSwitch}
          className={authLink}
        >
          {isLogin ? "Create an account" : "Log in"}
        </button>
      </p>
    </>
  );
}
