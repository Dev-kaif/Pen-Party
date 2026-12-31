import type { Answer } from "@repo/canvas-engine";
import {
  answerLabel,
  problemNumber,
  type SolvedProblem,
} from "@repo/common/chat";

/** Breaks lines between words, so that text on the canvas stays narrow. */
function wrap(value: string, width: number) {
  const lines = [""];
  for (const word of value.split(/\s+/)) {
    const current = lines[lines.length - 1]!;
    if (current && current.length + word.length + 1 > width) lines.push(word);
    else lines[lines.length - 1] = current ? `${current} ${word}` : word;
  }
  return lines.join("\n");
}

/** What goes on the canvas: only answers, numbered as in the chat. */
export const answersToPlace = (
  problems: Array<SolvedProblem & Pick<Answer, "box">>,
): Answer[] =>
  problems.flatMap((item, index) =>
    item.answer
      ? {
          problem: item.problem,
          label: answerLabel(item),
          number: problemNumber(index, problems.length),
          box: item.box,
        }
      : [],
  );

/** The working as text for the canvas. */
export const stepsText = (problems: SolvedProblem[]) =>
  problems
    .map(({ problem, steps }, index) => {
      if (!steps.length) return "";
      const number = problemNumber(index, problems.length);
      return [
        ...(number ? [wrap(`${number} ${problem}`, 52)] : []),
        ...steps.map((step, at) => wrap(`${at + 1}. ${step}`, 52)),
      ].join("\n");
    })
    .filter(Boolean)
    .join("\n\n");
