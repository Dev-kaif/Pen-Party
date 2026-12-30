"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, X } from "lucide-react";
import {
  forgetOwnKey,
  KEY_PROVIDERS,
  saveOwnKey,
  useOwnKey,
  type OwnKey,
} from "../ai/ownKey";
import { checkOwnKey } from "../ai/requests";
import { useNotification } from "../notification/notification";
import { Button, Choices } from "./controls";
import { apiErrorMessage } from "./errors";

export function AiKeyDialog({
  reason,
  onClose,
}: {
  /** Why this was opened, when the person did not ask for it. */
  reason?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { addNotification } = useNotification();
  const saved = useOwnKey();
  const [provider, setProvider] = useState<OwnKey["provider"]>(
    saved?.provider ?? "google",
  );
  const [key, setKey] = useState("");
  const [model, setModel] = useState(saved?.model ?? "");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const details = KEY_PROVIDERS[provider];
  const current = saved?.provider === provider ? saved : null;

  useEffect(() => {
    const node = dialog.current!;
    if (!node.open) node.showModal();
  }, []);

  const save = async () => {
    const own: OwnKey = {
      provider,
      key: key.trim() || current?.key || "",
      model: model.trim() || undefined,
    };
    if (!own.key) {
      setError("Enter your key.");
      return;
    }
    // Headers cannot carry anything else.
    if (!/^[\x21-\x7e]+$/.test(own.key + (own.model ?? ""))) {
      setError("The key or model has characters that do not belong there.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await checkOwnKey(own);
      // Closing the dialog while the key is checked cancels saving it.
      if (!dialog.current) return;
      saveOwnKey(own, remember);
      addNotification("success", `AI now uses your ${details.name} key.`);
      onClose();
    } catch (problem) {
      setError(apiErrorMessage(problem, "The key could not be checked."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-modal="true"
      aria-label="Your own AI key"
      onClose={onClose}
      className="canvas-panel m-auto max-h-[85dvh] w-[min(420px,calc(100vw-2rem))] overflow-y-auto rounded-2xl p-0 text-zinc-100 backdrop:bg-black/60"
    >
      <form
        className="flex flex-col gap-4 p-6 text-[13px]"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Your own AI key</h2>
          <button
            type="button"
            aria-label="Close"
            className="canvas-press rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        {reason && (
          <p className="rounded-lg bg-amber-400/10 px-3 py-2 leading-relaxed text-amber-200">
            {reason} You can continue right away with your own key.
          </p>
        )}
        <p className="leading-relaxed text-zinc-400">
          Your requests are billed to your own account and have no daily limit
          here. Your key stays in this browser and goes straight to{" "}
          {details.name}. We never receive it.
        </p>
        <Choices
          value={provider}
          onChange={(next) => {
            setProvider(next);
            setKey("");
            setModel(saved?.provider === next ? (saved.model ?? "") : "");
            setError("");
          }}
          options={(
            Object.keys(KEY_PROVIDERS) as Array<keyof typeof KEY_PROVIDERS>
          ).map((value) => ({
            value,
            label: KEY_PROVIDERS[value].name,
            content: KEY_PROVIDERS[value].name,
          }))}
        />
        <label className="flex flex-col gap-1.5 text-zinc-300">
          <span className="flex justify-between">
            API key
            <a
              href={details.getKey}
              target="_blank"
              rel="noreferrer"
              className="text-indigo-300 hover:underline"
            >
              Get a key
            </a>
          </span>
          <input
            autoFocus
            type="password"
            autoComplete="off"
            spellCheck={false}
            className="canvas-field"
            maxLength={300}
            value={key}
            placeholder={
              current ? `Saved, ends in ${current.key.slice(-4)}` : ""
            }
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-zinc-300">
          Model (optional)
          <input
            autoComplete="off"
            spellCheck={false}
            className="canvas-field"
            maxLength={120}
            value={model}
            placeholder={details.model}
            onChange={(event) => setModel(event.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-zinc-300">
          <input
            type="checkbox"
            className="accent-indigo-400"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          Remember in this browser until I log out
        </label>
        {error && (
          <p role="alert" className="text-xs text-red-300">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button
            type="submit"
            tone="primary"
            className="flex-1"
            disabled={busy || (!key.trim() && !current)}
          >
            {busy && <LoaderCircle size={14} className="animate-spin" />}
            {busy ? "Checking…" : "Check and save"}
          </Button>
          {saved && !busy && (
            <Button
              tone="danger"
              onClick={() => {
                forgetOwnKey();
                addNotification("info", "Your AI key was removed.");
                onClose();
              }}
            >
              Remove key
            </Button>
          )}
        </div>
      </form>
    </dialog>
  );
}
