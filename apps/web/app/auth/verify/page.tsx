"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/Component/auth/AuthShell";
import {
  AuthText,
  AuthTitle,
  explain,
  FormProblem,
  SubmitButton,
  type Problem,
} from "@/Component/auth/fields";
import {
  authClient,
  checkSession,
  returnPath,
  settled,
} from "@/Component/auth/session";
import { landingTheme } from "@/Component/landing/fonts";

/** Asks for a click, as mail scanners open every link in an email. */
function VerifyPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const next = searchParams.get("next");
  const [state, setState] = useState<"asking" | "busy" | "done" | "expired">(
    token ? "asking" : "expired",
  );
  const [problem, setProblem] = useState<Problem | null>(null);
  const login = `/auth?${new URLSearchParams({ login: "true", ...(next && { next }) })}`;

  const confirm = async () => {
    if (!token) return;
    setState("busy");
    setProblem(null);
    const { error } = await settled(
      authClient.verifyEmail({ query: { token } }),
    );
    if (error) {
      if (error.status === 401) return setState("expired");
      setState("asking");
      return setProblem(explain(error));
    }
    // A link that was used before confirms, but does not log in again.
    if (await checkSession()) router.replace(returnPath(next));
    else setState("done");
  };

  if (state === "done" || state === "expired")
    return (
      <AuthShell note={state === "done" ? "That\nworked" : "Try\nanother"}>
        <AuthTitle>
          {state === "done" ? "All set" : "This link is used up"}
        </AuthTitle>
        <AuthText>
          {state === "done"
            ? "Your email is confirmed. Log in to open your canvases."
            : "Log in with your email and password, and we send you a new link."}
        </AuthText>
        <Link
          href={login}
          className="landing-button mt-6 h-[62px]! w-full justify-center bg-(--ink) text-(--paper)"
        >
          Log in
        </Link>
      </AuthShell>
    );
  return (
    <AuthShell note={"One last\nclick"}>
      <AuthTitle>Almost there</AuthTitle>
      <AuthText>
        Confirm that this email is yours, and your account is ready.
      </AuthText>
      <div className="mt-6 flex flex-col gap-5">
        <FormProblem problem={problem} />
        <SubmitButton type="button" busy={state === "busy"} onClick={confirm}>
          {state === "busy" ? "Confirming…" : "Confirm email"}
        </SubmitButton>
      </div>
    </AuthShell>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className={`${landingTheme} min-h-dvh`} />}>
      <VerifyPage />
    </Suspense>
  );
}
