"use client";

import { useEffect, useRef, useState } from "react";
import {
  applyEdit,
  boundsOf,
  compileSvg,
  editProblem,
  inkLineArt,
  layoutDiagram,
  unionBounds,
  withNewIds,
  type Bounds,
  type CanvasElement,
  type DiagramDefinition,
  type EditedShape,
  type PictureContent,
} from "@repo/canvas-engine";
import type { FollowUp, ReadProblem } from "@repo/ai";
import {
  DRAWING_MAX_LENGTH,
  NOT_KEPT,
  type AiReply,
  type ChatCommand,
  type ChatMessage,
  type DrawnElement,
} from "@repo/common/chat";
import type { MathDefinition } from "@repo/math-engine";
import type { CanvasControls } from "../canvas Logic";
import type { Chat } from "../chat/useChat";
import { apiErrorMessage, isAiQuotaError } from "../canvas-ui/errors";
import { useNotification } from "../notification/notification";
import { getOwnKey } from "./ownKey";
import { requestDrawing, requestFollowUp, requestSolution } from "./requests";
import { answersToPlace } from "./solution";

type VectorResponse = {
  /** What the AI calls it. */
  summary?: string;
} & (
  | {
      kind: "elements";
      elements: Record<string, unknown>[];
      warnings?: string[];
    }
  | ({ kind: "diagram" } & DiagramDefinition)
  | { kind: "edit"; shapes: EditedShape[]; warnings?: string[] }
  | { kind: "svg"; svg: string }
  | { kind: "math"; definition: MathDefinition }
);

/** The AI names a font out of habit. On the canvas, all its text is ours. */
const inOurFont = (elements: CanvasElement[]) =>
  elements.map((element) =>
    element.type === "text" ? { ...element, fontFamily: undefined } : element,
  );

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

/** The name of a drawing, when the AI did not give it one. */
function titleFrom(command: "draw" | "improve", request: string) {
  const text = request
    .replace(/\s+/g, " ")
    .replace(/^(an?|the)\s+/i, "")
    .replace(/[.!?]+$/, "")
    .trim();
  if (!text) return command === "draw" ? "New drawing" : "Tidied up";
  const short = text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text;
  return short[0]!.toUpperCase() + short.slice(1);
}

/** The drawing for the chat, with as much of it as fits there. */
function toReply(
  title: string,
  elements: CanvasElement[],
  before?: CanvasElement[],
): AiReply {
  // Pictures are too large, and the card shows fine without them.
  const slim = (list: CanvasElement[]) =>
    list.filter(({ type }) => type !== "image") as DrawnElement[];
  const reply = { kind: "drawing" as const, title, elements: slim(elements) };
  const old = before && slim(before);
  const fits = (value: AiReply) =>
    JSON.stringify(value).length <= DRAWING_MAX_LENGTH;
  if (reply.elements.length > 500 || !fits(reply))
    return { ...reply, elements: [] };
  const full = { ...reply, before: old };
  return old?.length && old.length <= 500 && fits(full) ? full : reply;
}

/** A request with what it needs from the canvas, taken when it was sent. */
export type AiJob =
  | {
      command: "draw" | "improve";
      request: string;
      /** The selected elements as JSON, when improving. */
      context?: string;
      /** The same elements, that the answer refers to. */
      sent?: CanvasElement[];
      image: Promise<Blob | null>;
      /** What the result takes the place of, and where that is. */
      replaces: CanvasElement[];
      place: Bounds | null;
      /** Kept when only posting it failed, to not ask the AI twice. */
      drawn?: { title: string; elements: CanvasElement[] };
    }
  | {
      command: "solve";
      request: string;
      image: Promise<Blob | null>;
      /** What the image shows. */
      picture: PictureContent | null;
      /** Kept when only posting it failed, to not ask the AI twice. */
      solved?: ReadProblem[];
    }
  | { command: "ask"; followUp: FollowUp; answered?: string };

export type AiTask = {
  job: AiJob;
  /** The chat message that asked for it. */
  messageId: number;
  status: "running" | "failed";
  /** While solving: the picture is still on its way to the AI. */
  reading?: boolean;
  error?: string;
  /** The free requests are used up, and an own key would help. */
  offerKey?: boolean;
};

export function taskLabel({ job, reading }: AiTask) {
  if (job.command === "draw") return "Drawing…";
  if (job.command === "improve") return "Improving…";
  return reading ? "Reading the canvas…" : "Working it out…";
}

/** Long enough to read the first status. */
const READING_MS = 1000;
export const NOTHING_SELECTED = "Nothing is selected.";
const NOT_POSTED =
  "The answer is ready, but it could not be posted. Check your connection.";

/**
 * One AI request at a time. What goes on the canvas is a preview first, that
 * is kept or removed. This belongs to the page, so closing the chat does not
 * lose a request.
 */
export function useAiCommand(
  controls: CanvasControls | null,
  roomId: number | undefined,
  { sendReply, setResult }: Pick<Chat, "sendReply" | "setResult">,
) {
  const { addNotification } = useNotification();
  const [task, setTask] = useState<AiTask | null>(null);
  const [preview, setPreview] = useState<{
    /** The message that links to it once it is kept. */
    messageId: number;
    command: ChatCommand;
    elements: CanvasElement[];
    /** Hidden while the preview is there, and gone once it is kept. */
    replaces: string[];
  } | null>(null);
  const request = useRef<AbortController | null>(null);
  // The canvas can be set up again while a request is running.
  const latest = useRef({ controls, sendReply });
  useEffect(() => {
    latest.current = { controls, sendReply };
  }, [controls, sendReply]);
  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!controls || !preview) return;
    controls.previewGeneratedElements(preview.elements, preview.replaces);
    return () => controls.previewGeneratedElements(null);
  }, [controls, preview]);

  const BUSY = "The AI is still working. Wait for it, or stop it first.";
  const busy = task?.status === "running";

  /** Collects what a command needs. Returns the reason when it cannot run. */
  const prepare = (
    command: ChatCommand,
    request: string,
    /** An earlier attempt at the same drawing. */
    instead: string[] = [],
  ): AiJob | string => {
    if (!controls || !roomId) return "The canvas is still opening.";
    if (busy) return BUSY;
    if (preview) return "Keep or remove the last result first.";
    if (command === "draw") {
      if (!request) return "Say what to draw after /draw.";
      const replaces = controls.elementsOf(instead);
      return {
        command,
        request,
        image: Promise.resolve(null),
        replaces,
        place: unionBounds(replaces.map(boundsOf)),
      };
    }
    const selected = controls.getSelectedShapesInfo().map(({ shape }) => shape);
    if (!selected.length) return NOTHING_SELECTED;
    if (command === "solve")
      return {
        command,
        request,
        picture: controls.pictureContent(),
        image: controls.captureImage(true, 2048),
      };
    const context = JSON.stringify(
      selected.map((element) => ({
        element: { ...element, id: undefined, src: undefined },
      })),
    );
    const problem = editProblem(selected);
    if (problem) return problem;
    // The AI cannot draw a photo again, so those stay where they are.
    const replaces = selected.filter(({ type }) => type !== "image");
    return {
      command,
      request,
      context,
      sent: selected,
      image: controls.captureImage(true, 1536),
      replaces,
      place: unionBounds(replaces.map(boundsOf)),
    };
  };

  /** A question about a solution. It leaves the canvas alone. */
  const prepareQuestion = (followUp: FollowUp): AiJob | string =>
    busy ? BUSY : { command: "ask", followUp };

  const post = async (messageId: number, reply: AiReply) => {
    const message = await latest.current.sendReply(messageId, reply);
    if (!message) throw new Error(NOT_POSTED);
    return message;
  };

  const solve = async (
    job: Extract<AiJob, { command: "solve" }>,
    messageId: number,
    signal: AbortSignal,
  ) => {
    if (!job.solved) {
      const started = Date.now();
      const image = await job.image;
      const working = () =>
        setTimeout(
          () => {
            if (!signal.aborted)
              setTask((current) => current && { ...current, reading: false });
          },
          Math.max(0, started + READING_MS - Date.now()),
        );
      const solved = await requestSolution(
        roomId!,
        { image, question: job.request },
        signal,
        working,
      );
      if (signal.aborted) return;
      job.solved = solved;
    }
    const { solved } = job;
    const reply = await post(messageId, {
      kind: "solution",
      problems: solved.map(({ problem, steps, answer, missing }) => ({
        problem,
        steps,
        answer,
        missing,
      })),
    });
    if (signal.aborted) return;
    const answers = answersToPlace(solved);
    // Nothing goes on the canvas when nothing could be read.
    if (!answers.length) return;
    const canvas = latest.current.controls;
    if (!canvas) throw new Error("The canvas was closed.");
    setPreview({
      messageId: reply.id,
      command: "solve",
      elements: canvas.placeAnswers(answers, job.picture),
      replaces: [],
    });
  };

  const draw = async (
    job: Extract<AiJob, { command: "draw" | "improve" }>,
    messageId: number,
    signal: AbortSignal,
  ) => {
    if (!job.drawn) {
      const data = await requestDrawing<VectorResponse>(
        job.command === "draw" ? "generate" : "improve",
        {
          roomId: roomId!,
          prompt:
            job.request ||
            "Improve the selected content while preserving its meaning and visual intent.",
          context: job.context,
          image: await job.image,
          signal,
        },
      );
      if (signal.aborted) return;
      const canvas = latest.current.controls;
      if (!canvas) throw new Error("The canvas was closed.");
      // They can have been moved or changed while the AI was working.
      const current = canvas.elementsOf(job.replaces.map(({ id }) => id));
      if (current.length) {
        job.replaces = current;
        job.place = unionBounds(current.map(boundsOf));
      }
      const title = data.summary || titleFrom(job.command, job.request);
      let warnings = data.kind === "edit" ? (data.warnings ?? []) : [];
      if (data.kind === "edit") {
        const changed = applyEdit(data.shapes, job.sent ?? [], current);
        const kept = new Set(current.map(({ id }) => id));
        job.drawn = {
          title,
          // Text that was there keeps the font someone chose for it.
          elements: withNewIds(
            changed.map((element) =>
              kept.has(element.id) ? element : inOurFont([element])[0]!,
            ),
          ),
        };
      } else {
        const result = toElements(data);
        warnings = result.warnings;
        const made = inOurFont(result.elements);
        job.drawn = {
          title,
          elements: canvas.prepareGeneratedElements(
            data.kind === "diagram" ? made : inkLineArt(made),
            {
              place: job.place,
              // Diagrams and plots have a size of their own that reads well.
              resize: data.kind === "elements" || data.kind === "svg",
            },
          ),
        };
      }
      if (warnings.length) addNotification("warning", warnings.join(" "));
    }
    const { title, elements } = job.drawn;
    const { replaces } = job;
    const reply = await post(
      messageId,
      toReply(
        title,
        elements,
        job.command === "improve" ? replaces : undefined,
      ),
    );
    if (signal.aborted) return;
    setPreview({
      messageId: reply.id,
      command: job.command,
      elements,
      replaces: replaces.map(({ id }) => id),
    });
  };

  const run = async (job: AiJob, messageId: number) => {
    if (!roomId) return;
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    const { signal } = abort;
    const reading = job.command === "solve" && !job.solved;
    setTask({ job, messageId, status: "running", reading });
    try {
      if (job.command === "solve") await solve(job, messageId, signal);
      else if (job.command === "ask") {
        job.answered ??= await requestFollowUp(roomId, job.followUp, signal);
        if (!signal.aborted)
          await post(messageId, { kind: "text", text: job.answered });
      } else await draw(job, messageId, signal);
      if (!signal.aborted) setTask(null);
    } catch (problem) {
      if (signal.aborted) return;
      setTask({
        job,
        messageId,
        status: "failed",
        error: apiErrorMessage(problem, "That did not work. Try again."),
        offerKey: isAiQuotaError(problem) && !getOwnKey(),
      });
    }
  };

  const link = ({ messageId, elements }: NonNullable<typeof preview>) =>
    setResult(
      messageId,
      elements.map(({ id }) => id),
    );

  return {
    task,
    preview,
    /** Where the preview is, on the canvas. */
    previewBounds: preview && unionBounds(preview.elements.map(boundsOf)),
    prepare,
    prepareQuestion,
    run,
    retry: () => {
      if (task?.status === "failed") void run(task.job, task.messageId);
    },
    /** Stops the request, or puts its error away. */
    stop: () => {
      request.current?.abort();
      setTask(null);
    },
    keep: () => {
      if (
        !preview ||
        !controls?.insertGeneratedElements(preview.elements, preview.replaces)
      )
        return;
      link(preview);
      setPreview(null);
    },
    remove: () => {
      // Linked to an answer that never came: everyone reads "Removed".
      if (preview?.command === "solve") link(preview);
      else if (preview) setResult(preview.messageId, [NOT_KEPT]);
      setPreview(null);
    },
    /** Puts back a drawing that was not kept, or removed later. */
    bringBack: ({ id, reply }: ChatMessage) => {
      if (reply?.kind !== "drawing" || !controls) return;
      const before = reply.before?.map((element) => element.id) ?? [];
      const ids = controls.bringBack(reply.elements, before);
      if (ids) setResult(id, ids);
      else addNotification("error", "That drawing could not be brought back.");
    },
  };
}
export type AiCommand = ReturnType<typeof useAiCommand>;
