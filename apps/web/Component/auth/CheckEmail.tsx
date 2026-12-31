"use client";

import { useEffect, useState } from "react";
import {
  authLink,
  AuthText,
  AuthTitle,
  explain,
  inTime,
  type AuthError,
} from "./fields";

const AGAIN_AFTER_SECONDS = 60;

export type SentEmail = { email: string; error?: AuthError | null };

/** Says that an email is on its way, and sends another one if it is not. */
export function CheckEmail({
  sent,
  text,
  onSendAgain,
  onBack,
}: {
  sent: SentEmail;
  text: string;
  onSendAgain: () => Promise<AuthError | null>;
  onBack: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(sent.error ?? null);
  const [wait, setWait] = useState(sent.error?.seconds ?? AGAIN_AFTER_SECONDS);
  const [again, setAgain] = useState(false);
  const isWaiting = wait > 0;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => setWait((left) => left - 1), 1000);
    return () => clearInterval(timer);
  }, [isWaiting]);

  const sendAgain = async () => {
    setBusy(true);
    const problem = await onSendAgain();
    setBusy(false);
    setError(problem);
    setAgain(!problem);
    setWait(problem ? (problem.seconds ?? 0) : AGAIN_AFTER_SECONDS);
  };

  return (
    <>
      <AuthTitle>Check your email</AuthTitle>
      <AuthText>
        {text} <b className="break-words">{sent.email}</b>. It can take a
        minute, and may end up in your spam folder.
      </AuthText>
      <div className="mt-6 text-[17px] leading-6">
        {/* A wait is already explained by the line below. */}
        {error && !error.seconds && (
          <p
            role="alert"
            className="mb-3 text-[15px] font-medium text-(--error)"
          >
            {explain(error).message}
          </p>
        )}
        {again && isWaiting && (
          <p role="status" className="mb-3 font-bold">
            Sent again.
          </p>
        )}
        {isWaiting ? (
          <p className="text-(--hint) tabular-nums">
            Nothing there? You can send it again {inTime(wait)}.
          </p>
        ) : (
          <p>
            Nothing there?{" "}
            <button
              type="button"
              disabled={busy}
              onClick={sendAgain}
              className={authLink}
            >
              {busy ? "Sending…" : "Send it again"}
            </button>
          </p>
        )}
        <p className="mt-3">
          Wrong address?{" "}
          <button type="button" onClick={onBack} className={authLink}>
            Go back
          </button>
        </p>
      </div>
    </>
  );
}
