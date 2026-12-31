"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Pencil, RotateCw, Undo2, X } from "lucide-react";
import { exportSvg, type CanvasElement } from "@repo/canvas-engine";
import {
  NOT_KEPT,
  type ChatMessage,
  type DrawnElement,
} from "@repo/common/chat";
import { cn } from "@/lib/utils";
import type { AiCommand } from "../ai/useAiCommand";
import { canvasFontFace } from "../canvas Logic/font";
import { AnswerBar, useOnCanvas, type LinkProps } from "./AiAnswer";
import { action, actions, card } from "./styles";

/** A drawing as it was made, in the colors of the canvas it is read on. */
function Picture({
  elements,
  light,
  alt,
  className,
}: {
  elements: DrawnElement[];
  light: boolean;
  alt: string;
  className?: string;
}) {
  const [fontFace, setFontFace] = useState<string>();
  useEffect(() => {
    let current = true;
    void canvasFontFace().then((face) => current && setFontFace(face));
    return () => {
      current = false;
    };
  }, []);
  const src = useMemo(() => {
    if (fontFace === undefined || !elements.length) return "";
    try {
      return `data:image/svg+xml,${encodeURIComponent(
        exportSvg(elements as CanvasElement[], { light, fontFace }),
      )}`;
    } catch {
      // Not something this version can draw.
      return "";
    }
  }, [elements, light, fontFace]);
  return (
    <span className={cn("flex items-center justify-center", className)}>
      {src && (
        // A data address of our own drawing. There is nothing to optimize.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="h-full w-full object-contain" />
      )}
    </span>
  );
}

/** What /draw or /improve made, and what can be done with it. */
export function DrawingCard({
  message,
  reply,
  own,
  ai,
  light,
  readOnly,
  request,
  isOnCanvas,
  onShow,
  onShowPreview,
  onTryAgain,
  onChange,
}: LinkProps & {
  reply: Extract<ChatMessage["reply"], { kind: "drawing" }>;
  ai: AiCommand;
  light: boolean;
  readOnly: boolean;
  /** The message that asked for it, when it is loaded. */
  request?: ChatMessage;
  onShowPreview: () => void;
  onTryAgain: (message: ChatMessage, request: ChatMessage) => void;
  onChange: (elementIds: string[]) => void;
}) {
  const { elementIds } = message;
  const { title, elements, before } = reply;
  const there = useOnCanvas(elementIds, own, isOnCanvas);
  const previewed = ai.preview?.messageId === message.id;
  // The preview starts just after this message comes in.
  const pending =
    previewed || (!!ai.task && ai.task.messageId === message.replyToId);
  const notKept =
    elementIds[0] === NOT_KEPT || (own && !elementIds.length && !pending);

  if (notKept || (elementIds.length > 0 && !there))
    return (
      <div className="flex min-h-16 items-stretch border-2 border-(--soft) text-base leading-tight">
        <Picture
          elements={elements}
          light={light}
          alt=""
          className="my-1.5 ml-2 h-12 w-[68px] shrink-0 self-center opacity-45"
        />
        <p className="min-w-0 flex-1 self-center px-2.5 py-2">
          <b className="block">{notKept ? "Not kept" : "Removed"}</b>
          <span className="block truncate text-sm text-(--hint)">{title}</span>
        </p>
        {own && !readOnly && elements.length > 0 && (
          <button
            type="button"
            disabled={!!ai.preview}
            title={ai.preview ? "Keep or remove the last result first" : ""}
            onClick={() => ai.bringBack(message)}
            className="canvas-press flex shrink-0 items-center gap-2 border-l border-(--soft) px-3 font-bold hover:bg-(--ink)/8 focus-visible:-outline-offset-3! disabled:opacity-50"
          >
            <Undo2 size={16} aria-hidden />
            Bring back
          </button>
        )}
      </div>
    );

  const canChange = !readOnly && elementIds.length > 0 && !pending;
  const canTry = canChange && request?.command === "draw";
  return (
    <div className={card}>
      {elements.length > 0 &&
        (before ? (
          <div className="chat-paper flex divide-x divide-(--soft)">
            {(
              [
                ["Before", before],
                ["After", elements],
              ] as const
            ).map(([label, shapes]) => (
              <figure key={label} className="min-w-0 flex-1 px-2.5 pt-1.5 pb-2">
                <figcaption className="text-sm text-(--hint)">
                  {label}
                </figcaption>
                <Picture
                  elements={shapes}
                  light={light}
                  alt={`${label}: ${title}`}
                  className="h-[88px]"
                />
              </figure>
            ))}
          </div>
        ) : (
          <Picture
            elements={elements}
            light={light}
            alt={title}
            className="chat-paper h-[124px] px-4 py-2.5"
          />
        ))}
      <AnswerBar
        small
        label={title}
        elementIds={elementIds}
        own={own}
        pending={previewed}
        isOnCanvas={isOnCanvas}
        onShow={onShow}
        onShowPreview={onShowPreview}
      />
      {previewed ? (
        <div className="flex">
          <button
            type="button"
            onClick={ai.keep}
            className={cn(action, "bg-(--ink) text-(--paper) hover:bg-(--ink)")}
          >
            <Check size={17} aria-hidden />
            Keep
          </button>
          <button type="button" onClick={ai.remove} className={action}>
            <X size={17} aria-hidden />
            Remove
          </button>
        </div>
      ) : (
        (canTry || canChange) && (
          <div className={actions}>
            {canTry && (
              <button
                type="button"
                title="Draw it again, in place of this one"
                onClick={() => onTryAgain(message, request)}
                className={action}
              >
                <RotateCw size={16} aria-hidden />
                Try again
              </button>
            )}
            {canChange && (
              <button
                type="button"
                title="Say what to improve"
                onClick={() => onChange(elementIds)}
                className={action}
              >
                <Pencil size={16} aria-hidden />
                Change it
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}
