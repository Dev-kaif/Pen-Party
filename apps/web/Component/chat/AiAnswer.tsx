"use client";

import { useEffect, useState } from "react";
import { List, Locate, MessageSquareText } from "lucide-react";
import {
  answerLabel,
  problemNumber,
  type ChatMessage,
  type SolvedProblem,
} from "@repo/common/chat";
import type { AiCommand } from "../ai/useAiCommand";
import { onCanvasEvent } from "../canvas Logic/events";
import { cn } from "@/lib/utils";
import { action, actions, card, link } from "./styles";

/** What the AI read, on one line, numbered as everywhere else. */
export const problemsLine = (problems: SolvedProblem[]) =>
  problems
    .map(({ problem }, index) =>
      `${problemNumber(index, problems.length)} ${problem || "unreadable"}`.trim(),
    )
    .join("  ");

/** Whether two ways of writing a problem say the same. */
export function sameProblem(a: string, b: string) {
  const plain = (text: string) =>
    text
      .toLowerCase()
      .replace(/\s+/g, "")
      .replace(/×/g, "*")
      .replace(/÷/g, "/")
      .replace(/−/g, "-")
      .replace(/=?\??$/, "");
  return plain(a) === plain(b);
}

/** Drawings of others can arrive just after the message that links to them. */
const ARRIVAL_MS = 1500;

export function useOnCanvas(
  elementIds: string[],
  own: boolean,
  isOnCanvas: (elementIds: string[]) => boolean,
) {
  const key = elementIds.join();
  const [there, setThere] = useState(() => !own || isOnCanvas(elementIds));
  useEffect(() => {
    if (!key) return;
    const ids = key.split(",");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      if (isOnCanvas(ids)) setThere(true);
      else timer = setTimeout(() => setThere(false), own ? 0 : ARRIVAL_MS);
    };
    check();
    // Sent after every change of the canvas, also by others.
    const stop = onCanvasEvent("viewport", check);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [key, own, isOnCanvas]);
  return there;
}

export type LinkProps = {
  message: ChatMessage;
  own: boolean;
  isOnCanvas: (elementIds: string[]) => boolean;
  onShow: (elementIds: string[]) => void;
};

/** Leads to what a message added, or says that it is gone. */
export function CanvasLink({ message, own, isOnCanvas, onShow }: LinkProps) {
  const { elementIds } = message;
  const there = useOnCanvas(elementIds, own, isOnCanvas);
  if (!elementIds.length) return null;
  if (!there) return <p className="mt-1 text-(--hint)">Removed from canvas</p>;
  return (
    <button
      type="button"
      className={cn(link, "mt-1 block")}
      onClick={() => onShow(elementIds)}
    >
      Show on canvas
    </button>
  );
}

const SHORT = 5;
const FIRST = 3;

/** "Multiply first: 3 × 240 = 720" as what is done, and the calculation. */
function splitStep(step: string) {
  const [, label, math] = /^([^:]{1,60}):\s+(.+)$/.exec(step) ?? [];
  const words = (text: string) => text.match(/[a-z]{3,}/gi)?.length ?? 0;
  if (label && math && /[\d=]/.test(math) && words(math) < 2)
    return { label, math };
  return words(step) ? { label: step, math: "" } : { label: "", math: step };
}

/** The answer or the title, and the way to it on the canvas. */
export function AnswerBar({
  label,
  small,
  elementIds,
  own,
  pending,
  isOnCanvas,
  onShow,
  onShowPreview,
}: {
  label: string;
  small?: boolean;
  elementIds: string[];
  /** Waits to be kept, so only the person who asked sees it. */
  pending: boolean;
  onShowPreview: () => void;
} & Pick<LinkProps, "own" | "isOnCanvas" | "onShow">) {
  const there = useOnCanvas(elementIds, own, isOnCanvas);
  return (
    <div className="flex min-h-[55px] items-center gap-3 bg-(--mark) py-1.5 pr-1.5 pl-[18px] text-(--on-mark)">
      <p
        className={cn(
          "canvas-hand min-w-0 flex-1 leading-[1.15] break-words select-text",
          small ? "text-[26px]" : "text-4xl",
        )}
      >
        {label}
      </p>
      {pending || (elementIds.length > 0 && there) ? (
        <button
          type="button"
          aria-label="Show on canvas"
          title="Show on canvas"
          onClick={() => (pending ? onShowPreview() : onShow(elementIds))}
          className="canvas-press flex size-10 shrink-0 items-center justify-center focus-visible:outline-(--on-mark)! focus-visible:-outline-offset-3! max-md:size-11"
        >
          <Locate size={21} aria-hidden />
        </button>
      ) : (
        elementIds.length > 0 && (
          <span className="max-w-[88px] pr-2 text-right text-[13px] leading-tight">
            Removed from canvas
          </span>
        )
      )}
    </div>
  );
}

function Steps({ steps }: { steps: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all || steps.length <= SHORT ? steps : steps.slice(0, FIRST);
  if (!steps.length) return null;
  return (
    <div className="px-3.5 py-3">
      <ol className="space-y-1">
        {shown.map((step, index) => {
          const { label, math } = splitStep(step);
          return (
            <li
              key={index}
              className="flex flex-wrap items-baseline gap-x-3 break-words select-text"
            >
              {label && <span className="min-w-0">{label}</span>}
              {math && (
                <span className="canvas-hand ml-auto min-w-0 text-right text-xl leading-[1.35]">
                  {math}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {shown.length < steps.length && (
        <button
          type="button"
          className={cn(link, "mt-1")}
          onClick={() => setAll(true)}
        >
          Show all steps
        </button>
      )}
    </div>
  );
}

/** A message from the AI: a solution, or the answer to a question about it. */
export function AiAnswer({
  message,
  own,
  ai,
  root,
  readOnly,
  isOnCanvas,
  onShow,
  onShowPreview,
  onAbout,
  onAddSteps,
}: LinkProps & {
  ai: AiCommand;
  /** The solution that a question would be about. */
  root: ChatMessage | null;
  readOnly: boolean;
  onShowPreview: () => void;
  onAbout: (message: ChatMessage) => void;
  onAddSteps: (message: ChatMessage) => void;
}) {
  const reply = message.reply!;
  const { elementIds } = message;
  const problems = reply.kind === "solution" ? reply.problems : [];
  const answers = problems.filter(({ answer }) => answer);
  const canAsk =
    !readOnly && !!root && (reply.kind === "text" || answers.length > 0);
  const canAdd = !readOnly && answers.some(({ steps }) => steps.length);
  // Each answer is a box and its text, in the order of the problems.
  const elementsOf = (item: SolvedProblem) => {
    const at = answers.indexOf(item) * 2;
    return elementIds.length === answers.length * 2
      ? elementIds.slice(at, at + 2)
      : elementIds;
  };
  return (
    <div className={card}>
      {reply.kind === "text" ? (
        <p className="px-3.5 py-3 break-words whitespace-pre-wrap select-text">
          {reply.text}
        </p>
      ) : answers.length || problems.some(({ missing }) => missing) ? (
        problems.map((item, index) => {
          const number = problemNumber(index, problems.length);
          return (
            <div key={index}>
              {number && (
                <p className="px-3.5 pt-3 break-words select-text">
                  <b>{number}</b> {item.problem}
                </p>
              )}
              {item.answer ? (
                <>
                  <Steps steps={item.steps} />
                  {number && !item.steps.length && <div className="h-3" />}
                  <AnswerBar
                    label={answerLabel(item)}
                    elementIds={elementsOf(item)}
                    own={own}
                    pending={ai.preview?.messageId === message.id}
                    isOnCanvas={isOnCanvas}
                    onShow={onShow}
                    onShowPreview={onShowPreview}
                  />
                </>
              ) : (
                <p
                  className={cn(
                    "px-3.5 pb-3 break-words select-text",
                    !number && "pt-3",
                  )}
                >
                  {item.missing
                    ? `I can’t solve this yet. Still needed: ${item.missing}. Add it to the canvas, or type it after /solve.`
                    : "I couldn’t read this one."}
                </p>
              )}
            </div>
          );
        })
      ) : (
        <p className="px-3.5 py-3">
          I couldn’t read a problem here, so I added nothing to the canvas.
          Select all of it, write it more clearly, or add what it says after
          /solve.
        </p>
      )}
      {(canAdd || canAsk) && (
        <div className={actions}>
          {canAdd && (
            <button
              type="button"
              title="Write the steps on the canvas"
              className={action}
              onClick={() => onAddSteps(message)}
            >
              <List size={18} aria-hidden />
              Add steps
            </button>
          )}
          {canAsk && (
            <button
              type="button"
              title="Ask the AI about this"
              className={action}
              onClick={() => onAbout(root)}
            >
              <MessageSquareText size={17} aria-hidden />
              {reply.kind === "text" ? "Ask more" : "Ask why"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
