"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { isSignedOutError } from "../axios";
import { Button } from "../canvas-ui/controls";
import { apiErrorMessage } from "../canvas-ui/errors";
import { joinRoom } from "./api";

/** A whole page that asks for a room's code. */
export function JoinScreen({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const join = async () => {
    setBusy(true);
    setError("");
    try {
      const { id } = await joinRoom(code);
      // A full load, as this can be shown on the address of that same canvas.
      window.location.assign(`/canvas/${id}`);
    } catch (problem) {
      if (isSignedOutError(problem)) return;
      setError(apiErrorMessage(problem, "Joining failed. Try again."));
      setBusy(false);
    }
  };
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#0d0d12] px-6 text-center text-zinc-100 [color-scheme:dark]">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="max-w-sm text-sm text-zinc-400">{message}</p>
      <form
        className="flex w-full max-w-xs flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && code.trim()) void join();
        }}
      >
        <input
          autoFocus
          aria-label="Room code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="K7PM-4XQD"
          maxLength={20}
          className="canvas-field text-center font-mono text-base uppercase tracking-widest"
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
        {error && (
          <p role="alert" className="text-xs text-red-300">
            {error}
          </p>
        )}
        <Button type="submit" tone="primary" disabled={busy || !code.trim()}>
          {busy && <LoaderCircle size={14} className="animate-spin" />}
          Join room
        </Button>
        <Button onClick={() => router.push("/Dashboard")}>
          Back to your canvases
        </Button>
      </form>
    </main>
  );
}
