"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthForm } from "@/Component/auth/AuthForm";
import { AuthShell } from "@/Component/auth/AuthShell";
import { CheckEmail, type SentEmail } from "@/Component/auth/CheckEmail";
import {
  authClient,
  ourAddress,
  returnPath,
  settled,
  useUser,
} from "@/Component/auth/session";
import { landingTheme } from "@/Component/landing/fonts";

function AuthPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const user = useUser();
  const next = searchParams.get("next");
  const isLogin = searchParams.get("login") === "true";
  const [sent, setSent] = useState<SentEmail | null>(null);

  // Covers logging in here, in another tab, and arriving already logged in.
  useEffect(() => {
    if (user) router.replace(returnPath(next));
  }, [user, next, router]);

  const switchMode = () => {
    const params = new URLSearchParams(searchParams);
    params.delete("error");
    if (isLogin) params.delete("login");
    else params.set("login", "true");
    router.replace(`/auth?${params}`);
  };

  if (sent)
    return (
      <AuthShell note={"Almost\nthere"}>
        <CheckEmail
          sent={sent}
          text="Click the link we sent to"
          onSendAgain={async () =>
            (
              await settled(
                authClient.sendVerificationEmail({
                  email: sent.email,
                  callbackURL: ourAddress(returnPath(next)),
                }),
              )
            ).error
          }
          onBack={() => setSent(null)}
        />
      </AuthShell>
    );
  return (
    <AuthShell note={isLogin ? "You left\noff here" : "Start with\none idea"}>
      <AuthForm
        mode={isLogin ? "login" : "signup"}
        next={next}
        googleError={searchParams.get("error")}
        onSwitch={switchMode}
        onSent={setSent}
      />
    </AuthShell>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className={`${landingTheme} min-h-dvh`} />}>
      <AuthPage />
    </Suspense>
  );
}
