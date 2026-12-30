"use client";

import { useEffect, useRef, useState } from "react";
import { KeyRound, LoaderCircle } from "lucide-react";
import type { CanvasElement } from "@repo/canvas-engine";
import axios from "../axios";
import { KEY_PROVIDERS, useOwnKey } from "../ai/ownKey";
import { BACKEND_URL } from "../Config";
import type { CanvasControls } from "../canvas Logic";
import { Button, Panel, StatusBar } from "./controls";
import { AI_TASK_LABELS, type Generation } from "./useGeneration";

const SUGGESTIONS = [
  "A flowchart of how a login works",
  "The water cycle with labels",
  "A rocket flying through space",
];

type Quota = { limit: number; remaining: number; resetsAt: string };

export function GeneratePanel({
  generation,
  controls,
  waiting,
  onOwnKey,
  onClose,
}: {
  generation: Generation;
  controls: CanvasControls;
  /** Another AI request is under way. This one can be prepared meanwhile. */
  waiting: boolean;
  onOwnKey: () => void;
  onClose: () => void;
}) {
  const { prompt, setPrompt, busy, error, result, requests } = generation;
  const improving = generation.mode === "improve";
  const placed = useRef<CanvasElement[]>([]);
  const ownKey = useOwnKey();
  const [quota, setQuota] = useState<Quota | null>(null);

  useEffect(() => {
    let current = true;
    axios
      .get<Quota>(`${BACKEND_URL}/api/ai/quota`)
      .then(({ data }) => current && setQuota(data))
      // The server still enforces the limit, so this is only left out.
      .catch(() => current && setQuota(null));
    return () => {
      current = false;
    };
  }, [requests]);

  // Shown in the middle of the view, also when the panel is opened again.
  useEffect(() => {
    if (!result.length) return;
    placed.current = controls.prepareGeneratedElements(result);
    controls.previewGeneratedElements(placed.current);
    return () => controls.previewGeneratedElements(null);
  }, [controls, result]);

  const outOfRequests = !ownKey && quota?.remaining === 0;
  const offerOwnKey = !ownKey && (outOfRequests || generation.budgetSpent);

  return (
    <Panel
      title={improving ? "Improve selection" : "Generate a drawing"}
      onClose={onClose}
      from="top left"
      className="left-4 top-[68px] max-h-[calc(100dvh-220px)] w-[340px] max-w-[calc(100vw-2rem)]"
    >
      <form
        className="flex flex-col gap-3 text-[13px]"
        onSubmit={(event) => {
          event.preventDefault();
          if (!outOfRequests && !waiting) void generation.generate();
        }}
      >
        <textarea
          autoFocus
          aria-label="Prompt"
          // Not disabled: that drops focus, and typing would reach the canvas.
          readOnly={busy}
          className={`canvas-field min-h-24 resize-y ${busy ? "cursor-default opacity-50" : ""}`}
          maxLength={4000}
          value={prompt}
          placeholder={
            improving
              ? "What should change? Leave empty for a general cleanup."
              : "Describe a diagram, an illustration or a plot"
          }
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey))
              event.currentTarget.form?.requestSubmit();
          }}
        />
        {!improving && !prompt && !result.length && (
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="canvas-press rounded-lg bg-white/[0.06] px-2.5 py-1 text-left text-xs text-zinc-300 hover:bg-white/[0.12]"
                onClick={() => setPrompt(suggestion)}
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}
        {improving && (
          <label
            className={`flex items-center gap-2 text-zinc-300 ${busy ? "opacity-50" : ""}`}
          >
            <input
              type="checkbox"
              className="accent-indigo-400"
              checked={generation.withScreenshot}
              disabled={busy}
              onChange={(event) =>
                generation.setWithScreenshot(event.target.checked)
              }
            />
            Send a picture of the selection too
          </label>
        )}
        {busy && (
          <p className="text-xs text-zinc-400">
            You can close this and keep drawing. The result will wait for you.
          </p>
        )}
        {waiting && (
          <p className="text-xs text-zinc-400">
            The AI is still working on something else. You can send this when it
            is done.
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs text-red-300">
            {error}
          </p>
        )}
        {result.length > 0 && (
          <p className="text-xs text-zinc-400">
            The preview is on the canvas. It is not saved until you insert it.
          </p>
        )}
        <div className="flex gap-2">
          {result.length > 0 && !busy && (
            <Button
              tone="primary"
              className="flex-1"
              onClick={() => {
                if (!controls.insertGeneratedElements(placed.current)) return;
                generation.clearResult();
                onClose();
              }}
            >
              Insert
            </Button>
          )}
          <Button
            type="submit"
            tone={result.length ? "default" : "primary"}
            className="flex-1"
            disabled={
              busy || waiting || outOfRequests || (!improving && !prompt.trim())
            }
          >
            {busy && <LoaderCircle size={14} className="animate-spin" />}
            {busy
              ? AI_TASK_LABELS[generation.mode]
              : result.length
                ? "Try again"
                : "Generate"}
          </Button>
          {busy && <Button onClick={generation.cancel}>Cancel</Button>}
        </div>
        {offerOwnKey ? (
          <div className="flex flex-col gap-2.5 rounded-lg bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
            <p>
              {outOfRequests
                ? `You have used today's ${quota!.limit} free AI requests. More at ${new Date(quota!.resetsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, or continue now with your own key.`
                : "This app's AI is busy or its budget is used up. Try again later, or continue now with your own key."}
            </p>
            <Button tone="primary" onClick={onOwnKey}>
              <KeyRound size={14} />
              Add your own key
            </Button>
          </div>
        ) : (
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <p className="text-zinc-500">
              {ownKey
                ? `Using your ${KEY_PROVIDERS[ownKey.provider].name} key`
                : quota
                  ? `${quota.remaining} of ${quota.limit} AI requests left today`
                  : ""}
            </p>
            <button
              type="button"
              className="shrink-0 text-indigo-300 hover:underline"
              onClick={onOwnKey}
            >
              {ownKey ? "Change" : "Use your own key"}
            </button>
          </div>
        )}
      </form>
    </Panel>
  );
}

/** Stands in for a closed panel while its drawing is made or waits. */
export function GenerationStatus({
  generation,
  onShow,
}: {
  generation: Generation;
  onShow: () => void;
}) {
  const { busy, result } = generation;
  const failed = !!generation.error || generation.budgetSpent;
  if (!busy && !failed && !result.length) return null;
  const improving = generation.mode === "improve";
  return (
    <StatusBar
      busy={busy}
      highlight={!busy && !failed}
      onShow={onShow}
      onDiscard={
        busy
          ? undefined
          : () => {
              generation.clearError();
              generation.clearResult();
            }
      }
    >
      {busy
        ? AI_TASK_LABELS[generation.mode]
        : failed
          ? `${improving ? "Improving" : "Generating"} failed`
          : "Your drawing is ready"}
    </StatusBar>
  );
}
