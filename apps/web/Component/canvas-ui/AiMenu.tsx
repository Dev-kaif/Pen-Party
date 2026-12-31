"use client";

import { useState, type ReactNode } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Check, ChevronUp, LoaderCircle } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { AI_TASK_LABELS, type AiTask } from "./useGeneration";

export type AiActions = {
  readOnly: boolean;
  ready: boolean;
  hasSelection: boolean;
  /** The AI request that is under way. */
  aiTask: AiTask | null;
  openPanel: string | null;
  onGenerate: () => void;
  onImprove: () => void;
  onSolve: () => void;
  onStopSolving: () => void;
  onOwnKey: () => void;
};

type Item = {
  title: string;
  description?: string;
  marker?: ReactNode;
  disabled?: boolean;
  onSelect: () => void;
};

function items(ai: AiActions, phone: boolean): Item[] {
  const marker = (task: AiTask) =>
    ai.aiTask === task ? (
      <LoaderCircle
        size={15}
        aria-label="In progress"
        className="animate-spin"
      />
    ) : ai.openPanel === task ? (
      <Check size={15} aria-label="Open" />
    ) : null;
  const solving = ai.aiTask === "solve";
  return [
    ...(ai.readOnly
      ? []
      : [
          {
            title: phone ? "Generate a drawing" : "Generate a drawing…",
            description: "Describe it and get editable shapes",
            marker: marker("generate"),
            onSelect: ai.onGenerate,
          },
          {
            title: phone ? "Improve a sketch" : "Improve selection…",
            description: ai.hasSelection
              ? "Tidy the drawing you selected"
              : "Select a rough drawing first",
            marker: marker("improve"),
            disabled: !ai.hasSelection && ai.aiTask !== "improve",
            onSelect: ai.onImprove,
          },
        ]),
    solving
      ? {
          title: "Stop solving",
          marker: marker("solve"),
          onSelect: ai.onStopSolving,
        }
      : {
          title: ai.hasSelection ? "Solve selection" : "Solve canvas",
          description: ai.aiTask
            ? "Wait for the current one to finish"
            : "Get the answer to what you wrote or drew",
          disabled: !!ai.aiTask,
          onSelect: ai.onSolve,
        },
  ];
}

const ownKey = (phone: boolean) =>
  phone ? "Use your own AI key" : "Use your own AI key…";

function Text({ item }: { item: Item }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col text-left">
      <span className="flex items-center gap-2 font-bold ai-title">
        {item.title}
        {item.marker}
      </span>
      {item.description && (
        <span className="text-(--hint)">{item.description}</span>
      )}
    </span>
  );
}

const buttonLabel = (ai: AiActions) =>
  ai.aiTask ? (
    <>
      <LoaderCircle size={16} className="animate-spin" />
      <span className="sr-only">{AI_TASK_LABELS[ai.aiTask]}</span>
    </>
  ) : (
    "AI"
  );

export function AiMenu(ai: AiActions) {
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger
        disabled={!ai.ready}
        className="canvas-press ml-3 flex h-9 w-[70px] shrink-0 items-center justify-center gap-3 bg-(--mark) text-sm font-bold text-(--on-mark) disabled:opacity-50"
      >
        {buttonLabel(ai)}
        <ChevronUp size={16} aria-hidden />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          side="top"
          align="end"
          sideOffset={12}
          collisionPadding={8}
          style={
            {
              "--from": "var(--radix-dropdown-menu-content-transform-origin)",
            } as React.CSSProperties
          }
          className="canvas-panel canvas-pop z-[60] w-[268px] py-2 text-[13px]"
        >
          {items(ai, false).map((item) => (
            <Dropdown.Item
              key={item.title}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className="ai-item flex cursor-pointer px-4 py-1.5 outline-none data-[disabled]:cursor-default data-[disabled]:opacity-45 data-[highlighted]:bg-(--ink)/8"
            >
              <Text item={item} />
            </Dropdown.Item>
          ))}
          <Dropdown.Separator className="mx-4 my-1.5 h-px bg-(--soft)" />
          <Dropdown.Item
            onSelect={ai.onOwnKey}
            className="cursor-pointer px-4 py-1.5 outline-none data-[highlighted]:bg-(--ink)/8"
          >
            {ownKey(false)}
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

/** The same choices as a sheet, for phones. */
export function AiSheet({
  className,
  ...ai
}: AiActions & { className?: string }) {
  const [open, setOpen] = useState(false);
  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <>
      <button
        type="button"
        disabled={!ai.ready}
        onClick={() => setOpen(true)}
        className={cn(
          "canvas-press flex items-center justify-center bg-(--mark) text-lg font-bold text-(--on-mark) disabled:opacity-50",
          className,
        )}
      >
        {buttonLabel(ai)}
      </button>
      {open && (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent>
            <DialogTitle>
              <span className="bg-(--mark) box-decoration-clone px-2 text-(--on-mark)">
                Ask the AI
              </span>
            </DialogTitle>
            <ul className="border-t-2 border-(--soft) text-[17px]">
              {items(ai, true).map((item) => (
                <li key={item.title} className="border-b-2 border-(--soft)">
                  <button
                    type="button"
                    disabled={item.disabled}
                    onClick={choose(item.onSelect)}
                    className="flex w-full cursor-pointer py-3.5 text-[19px] leading-7 disabled:cursor-default disabled:opacity-45 [&_span.text-\(--hint\)]:text-[17px]"
                  >
                    <Text item={item} />
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={choose(ai.onOwnKey)}
              className="w-full cursor-pointer pt-5 text-left text-[19px] font-bold"
            >
              {ownKey(true)}
            </button>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
