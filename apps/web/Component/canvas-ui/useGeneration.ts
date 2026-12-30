"use client";

import { useEffect, useRef, useState } from "react";
import {
  compileSvg,
  layoutDiagram,
  type CanvasElement,
  type DiagramDefinition,
} from "@repo/canvas-engine";
import type { MathDefinition } from "@repo/math-engine";
import { getOwnKey } from "../ai/ownKey";
import { requestDrawing } from "../ai/requests";
import { useNotification } from "../notification/notification";
import type { CanvasControls } from "../canvas Logic";
import { apiErrorMessage, isAiQuotaError } from "./errors";

type VectorResponse =
  | {
      kind: "elements";
      elements: Record<string, unknown>[];
      warnings?: string[];
    }
  | ({ kind: "diagram" } & DiagramDefinition)
  | { kind: "svg"; svg: string }
  | { kind: "math"; definition: MathDefinition };

function toElements(data: VectorResponse) {
  if (data.kind === "elements")
    return {
      elements: data.elements.map(
        (element) => ({ ...element, id: crypto.randomUUID() }) as CanvasElement,
      ),
      warnings: data.warnings ?? [],
    };
  if (data.kind === "diagram")
    return { elements: layoutDiagram(data), warnings: [] };
  if (data.kind === "svg") return compileSvg(data.svg);
  if (data.kind === "math")
    return {
      elements: [
        {
          id: crypto.randomUUID(),
          type: "mathematical",
          x: 0,
          y: 0,
          definition: data.definition,
          strokeColor: "#ffffff",
          strokeWidth: 3,
        } as CanvasElement,
      ],
      warnings: [],
    };
  throw new Error("The AI returned something this canvas cannot draw.");
}

/**
 * One AI drawing, from prompt to result. This belongs to the page and not to
 * the panel, so closing the panel does not lose a request that is paid for.
 */
export function useGeneration(
  mode: "generate" | "improve",
  controls: CanvasControls | null,
  roomId: number | undefined,
) {
  const { addNotification } = useNotification();
  const [prompt, setPrompt] = useState("");
  const [withScreenshot, setWithScreenshot] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [budgetSpent, setBudgetSpent] = useState(false);
  const [result, setResult] = useState<CanvasElement[]>([]);
  /** Goes up after every request, as a sign that the quota changed. */
  const [requests, setRequests] = useState(0);
  const request = useRef<AbortController | null>(null);
  // The canvas can be set up again while a request is running.
  const latestControls = useRef(controls);
  useEffect(() => {
    latestControls.current = controls;
  }, [controls]);
  useEffect(() => () => request.current?.abort(), []);

  const generate = async () => {
    if (busy || !controls || !roomId) return;
    const improving = mode === "improve";
    const selected = improving ? controls.getSelectedShapesInfo() : [];
    if (improving && !selected.length) {
      setError("Select something on the canvas first.");
      return;
    }
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    setBusy(true);
    setError("");
    setBudgetSpent(false);
    try {
      let context: string | undefined;
      let image: Blob | null = null;
      if (improving) {
        context = JSON.stringify(
          selected.map(({ shape, bounds }) => {
            const {
              id: _id,
              src: _src,
              ...element
            } = shape as typeof shape & {
              src?: string;
            };
            return { element, bounds };
          }),
        );
        if (context.length > 55_000)
          throw new Error("That is too much at once. Select fewer elements.");
        if (withScreenshot) image = await controls.captureImage(true, 1536);
      }
      const data = await requestDrawing<VectorResponse>(mode, {
        roomId,
        prompt:
          prompt.trim() ||
          "Improve the selected content while preserving its meaning and visual intent.",
        context,
        image,
        signal: abort.signal,
      });
      const { elements, warnings } = toElements(data);
      if (abort.signal.aborted) return;
      // Fails here, and not later in the panel, when it cannot be placed.
      latestControls.current?.prepareGeneratedElements(elements);
      setResult(elements);
      if (warnings.length) addNotification("warning", warnings.join(" "));
    } catch (problem) {
      if (abort.signal.aborted) return;
      // The offer to use your own key explains this one.
      if (isAiQuotaError(problem) && !getOwnKey()) setBudgetSpent(true);
      else setError(apiErrorMessage(problem, "Generating failed. Try again."));
    } finally {
      if (request.current === abort) setBusy(false);
      setRequests((count) => count + 1);
    }
  };

  return {
    mode,
    prompt,
    setPrompt,
    withScreenshot,
    setWithScreenshot,
    busy,
    error,
    budgetSpent,
    result,
    requests,
    generate,
    cancel: () => {
      request.current?.abort();
      setBusy(false);
    },
    clearError: () => {
      setError("");
      setBudgetSpent(false);
    },
    /** Forgets the result once it is inserted or not wanted. */
    clearResult: () => setResult([]),
  };
}
export type Generation = ReturnType<typeof useGeneration>;

/** The AI request that is under way. There is only one at a time. */
export type AiTask = Generation["mode"] | "solve";
export const AI_TASK_LABELS: Record<AiTask, string> = {
  generate: "Generating…",
  improve: "Improving…",
  solve: "Solving…",
};
