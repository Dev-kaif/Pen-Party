"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthShell } from "@/Component/auth/AuthShell";
import {
  authLink,
  AuthText,
  AuthTitle,
  explain,
  FormProblem,
  PASSWORD_MIN_LENGTH,
  PasswordField,
  SubmitButton,
  type Problem,
} from "@/Component/auth/fields";
import { authClient, checkSession, settled } from "@/Component/auth/session";
import { landingTheme } from "@/Component/landing/fonts";

function ResetPage() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"asking" | "busy" | "done" | "expired">(
    token ? "asking" : "expired",
  );
  const [problem, setProblem] = useState<Problem | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state !== "asking" || !token) return;
    const field = event.currentTarget.querySelector("input")!;
    const newPassword = field.value;
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setProblem({
        field: "password",
        message: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
      });
      field.focus();
      return;
    }
    setState("busy");
    setProblem(null);
    const { error } = await settled(
      authClient.resetPassword({ token, newPassword }),
    );
    if (!error) {
      // Every session has ended, also one in this browser.
      void checkSession();
      setState("done");
    } else if (error.code === "INVALID_TOKEN") setState("expired");
    else {
      setState("asking");
      setProblem(explain(error));
    }
  };

  if (state === "done")
    return (
      <AuthShell note={"Good\nas new"}>
        <AuthTitle>All set</AuthTitle>
        <AuthText>
          Your new password works now. You were logged out everywhere else.
        </AuthText>
        <Link
          href="/auth?login=true"
          className="landing-button mt-6 h-[62px]! w-full justify-center bg-(--ink) text-(--paper)"
        >
          Log in
        </Link>
      </AuthShell>
    );
  if (state === "expired")
    return (
      <AuthShell note={"Try\nanother"}>
        <AuthTitle>This link is used up</AuthTitle>
        <AuthText>
          A link works once, for one hour. Ask for a new one to choose your
          password.
        </AuthText>
        <Link
          href="/auth/forgot"
          className="landing-button mt-6 h-[62px]! w-full justify-center bg-(--ink) text-(--paper)"
        >
          Send me a new link
        </Link>
      </AuthShell>
    );
  return (
    <AuthShell note={"Make it a\ngood one"}>
      <AuthTitle>New password</AuthTitle>
      <form
        noValidate
        onSubmit={submit}
        onChange={() => problem && setProblem(null)}
        className="mt-7 flex flex-col gap-5"
      >
        <PasswordField isNew label="New password" problem={problem} />
        <FormProblem problem={problem} />
        <SubmitButton busy={state === "busy"}>
          {state === "busy" ? "Saving…" : "Save password"}
        </SubmitButton>
      </form>
      <p className="mt-[22px] text-[17px] leading-6">
        Changed your mind?{" "}
        <Link href="/auth?login=true" className={authLink}>
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className={`${landingTheme} min-h-dvh`} />}>
      <ResetPage />
    </Suspense>
  );
}
