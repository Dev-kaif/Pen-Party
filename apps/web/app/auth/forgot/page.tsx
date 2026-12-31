"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthShell } from "@/Component/auth/AuthShell";
import { CheckEmail, type SentEmail } from "@/Component/auth/CheckEmail";
import {
  authLink,
  AuthText,
  AuthTitle,
  explain,
  FormProblem,
  isEmail,
  SubmitButton,
  TextField,
  type Problem,
} from "@/Component/auth/fields";
import { authClient, settled } from "@/Component/auth/session";

const request = async (email: string) =>
  (await settled(authClient.requestPasswordReset({ email }))).error;

export default function ForgotPage() {
  const [sent, setSent] = useState<SentEmail | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const field = event.currentTarget.querySelector("input")!;
    const email = field.value.trim();
    if (!isEmail(email)) {
      setProblem({ field: "email", message: "Enter a valid email address." });
      field.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    const error = await request(email);
    setBusy(false);
    if (error) setProblem(explain(error));
    else setSent({ email });
  };

  if (sent)
    return (
      <AuthShell note={"Almost\nthere"}>
        <CheckEmail
          sent={sent}
          // Does not say whether there is one.
          text="If there is an account for it, a link to choose a new password is on its way to"
          onSendAgain={() => request(sent.email)}
          onBack={() => setSent(null)}
        />
      </AuthShell>
    );
  return (
    <AuthShell note={"Happens to\nall of us"}>
      <AuthTitle>Forgot it?</AuthTitle>
      <AuthText>
        Enter your email, and we send you a link to choose a new password.
      </AuthText>
      <form
        noValidate
        onSubmit={submit}
        onChange={() => problem && setProblem(null)}
        className="mt-6 flex flex-col gap-5"
      >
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
        <FormProblem problem={problem} />
        <SubmitButton busy={busy}>
          {busy ? "Sending…" : "Send me a link"}
        </SubmitButton>
      </form>
      <p className="mt-[22px] text-[17px] leading-6">
        Remembered it?{" "}
        <Link href="/auth?login=true" className={authLink}>
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
