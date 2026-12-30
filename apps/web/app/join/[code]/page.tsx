"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { isSignedOutError } from "@/Component/axios";
import { apiErrorMessage } from "@/Component/canvas-ui/errors";
import { joinRoom } from "@/Component/rooms/api";
import { JoinScreen } from "@/Component/rooms/JoinScreen";

/** Opened from an invite link. Signed-out visitors log in first. */
export default function JoinPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const router = useRouter();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    joinRoom(decodeURIComponent(code)).then(
      // Replaced, so that going back does not join again.
      ({ id }) => current && router.replace(`/canvas/${id}`),
      (problem) => {
        if (current && !isSignedOutError(problem))
          setError(apiErrorMessage(problem, "Joining failed. Try again."));
      },
    );
    return () => {
      current = false;
    };
  }, [code, router]);
  if (error)
    return <JoinScreen title="This invite did not work" message={error} />;
  return (
    <main
      role="status"
      className="flex min-h-dvh items-center justify-center bg-[#0d0d12] text-sm text-zinc-500"
    >
      Joining the canvas…
    </main>
  );
}
