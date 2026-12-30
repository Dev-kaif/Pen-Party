"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AuthForm } from "@/Component/auth/AuthForm";
import { CanvasPreview } from "@/Component/auth/CanvasPreview";
import { returnPath, useUser } from "@/Component/auth/session";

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

  return (
    <div className="grid min-h-dvh bg-[#111116] text-zinc-100 lg:grid-cols-2">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <header className="flex items-center justify-between">
          <Link href="/" className="text-lg font-bold text-white">
            SketchWiz
          </Link>
          <Link
            href="/"
            className="flex items-center gap-1.5 text-[13px] text-zinc-400 hover:text-white"
          >
            <ArrowLeft size={14} />
            Home
          </Link>
        </header>
        <main className="flex flex-1 items-center justify-center py-10">
          <AuthForm
            // Starts over, so that no error or password carries over.
            key={isLogin ? "login" : "signup"}
            mode={isLogin ? "login" : "signup"}
            joining={!!next?.startsWith("/join/")}
            onSwitch={switchMode}
          />
        </main>
      </div>
      <div className="max-lg:hidden">
        <CanvasPreview />
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#111116]" />}>
      <AuthPage />
    </Suspense>
  );
}
