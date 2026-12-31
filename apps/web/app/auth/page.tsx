"use client";

import { Logo } from "@/Component/Logo";
import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthForm } from "@/Component/auth/AuthForm";
import { AuthPhoneScene, AuthScene } from "@/Component/auth/AuthScene";
import { returnPath, useUser } from "@/Component/auth/session";
import { landingTheme } from "@/Component/landing/fonts";
import { order } from "@/Component/landing/order";

function AuthPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const user = useUser();
  const next = searchParams.get("next");
  const isLogin = searchParams.get("login") === "true";

  // Covers logging in here, in another tab, and arriving already logged in.
  useEffect(() => {
    if (user) router.replace(returnPath(next));
  }, [user, next, router]);

  const switchMode = () => {
    const params = new URLSearchParams(searchParams);
    if (isLogin) params.delete("login");
    else params.set("login", "true");
    router.replace(`/auth?${params}`);
  };

  const note = isLogin ? "You left\noff here" : "Start with\none idea";

  return (
    <div className={`${landingTheme} auth-page`}>
      <Logo className="absolute top-5 left-5 z-10 md:top-[27px] md:left-8" />
      <AuthScene note={note} />
      <main className="flex min-h-dvh flex-col items-center pb-14 md:justify-center md:pt-24">
        <AuthPhoneScene note={note} />
        <div className="w-full max-w-[520px] px-5">
          <div className="auth-card relative md:top-[6px]">
            <AuthForm
              mode={isLogin ? "login" : "signup"}
              joining={!!next?.startsWith("/join/")}
              onSwitch={switchMode}
            />
            {[
              "-top-[9px] -left-[9px]",
              "-top-[9px] -right-[9px]",
              "-bottom-[9px] -left-[9px]",
              "-right-[9px] -bottom-[9px]",
            ].map((corner, i) => (
              <span
                key={corner}
                aria-hidden
                style={order(i)}
                className={`auth-corner absolute size-[18px] border-3 border-(--ink) bg-(--mark) ${corner}`}
              />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className={`${landingTheme} min-h-dvh`} />}>
      <AuthPage />
    </Suspense>
  );
}
