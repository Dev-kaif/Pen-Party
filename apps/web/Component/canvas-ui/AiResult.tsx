"use client";

import { Panel } from "./controls";

type Analysis = {
  expr?: unknown;
  result?: unknown;
  steps?: unknown;
  suggestion?: unknown;
  cleanedResponse?: unknown;
};

/** Results arrive as an object from the API and as JSON text from other people. */
export function parseAnalysis(message: unknown): Analysis | null {
  if (typeof message === "string") {
    try {
      return parseAnalysis(JSON.parse(message));
    } catch {
      return { cleanedResponse: message };
    }
  }
  return message && typeof message === "object" ? (message as Analysis) : null;
}

const text = (value: unknown) =>
  value === undefined || value === null || value === ""
    ? null
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

export function AiResult({
  analysis,
  onClose,
}: {
  analysis: Analysis;
  onClose: () => void;
}) {
  const steps = Array.isArray(analysis.steps)
    ? analysis.steps.map(text).filter(Boolean)
    : [];
  return (
    <Panel
      title="Solution"
      onClose={onClose}
      from="top left"
      className="left-4 top-[68px] max-h-[calc(100dvh-220px)] w-[360px] max-w-[calc(100vw-2rem)]"
    >
      <div className="flex select-text flex-col gap-3 text-sm leading-relaxed">
        {text(analysis.expr) && (
          <p className="break-words text-zinc-400">{text(analysis.expr)}</p>
        )}
        {text(analysis.result) && (
          <p className="break-words text-lg font-semibold text-white">
            {text(analysis.result)}
          </p>
        )}
        {steps.length > 0 && (
          <ol className="list-decimal space-y-1.5 pl-5 text-zinc-300 marker:text-zinc-500">
            {steps.map((step, index) => (
              <li key={index} className="break-words">
                {step}
              </li>
            ))}
          </ol>
        )}
        {text(analysis.suggestion) && (
          <p className="break-words border-t border-white/[0.07] pt-3 text-zinc-400">
            {text(analysis.suggestion)}
          </p>
        )}
        {text(analysis.cleanedResponse) && (
          <p className="whitespace-pre-wrap break-words text-zinc-300">
            {text(analysis.cleanedResponse)}
          </p>
        )}
      </div>
    </Panel>
  );
}
