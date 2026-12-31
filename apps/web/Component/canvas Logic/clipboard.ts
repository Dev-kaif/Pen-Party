import { boundsOf, type CanvasElement } from "@repo/canvas-engine";

/*
 * What is copied has two forms: its words as plain text, for every text box
 * and other app, and the shapes themselves, which only a canvas looks for.
 */

const TYPE = "sketchwiz/elements";
const SHAPES = /data-sketchwiz="([^"]*)"/;

/** The words in some shapes, in the order in which people read them. */
export function textOf(elements: readonly CanvasElement[]) {
  const texts = elements
    .flatMap((element) =>
      element.type === "text" && element.content.trim()
        ? [{ content: element.content.trim(), box: boundsOf(element) }]
        : [],
    )
    .sort((a, b) => a.box.minY - b.box.minY);
  const rows: (typeof texts)[] = [];
  for (const text of texts) {
    const first = rows.at(-1)?.[0];
    const middle = (text.box.minY + text.box.maxY) / 2;
    // Beside each other, unless one of them has several lines.
    if (
      first &&
      middle < first.box.maxY &&
      !`${first.content}${text.content}`.includes("\n")
    )
      rows.at(-1)!.push(text);
    else rows.push([text]);
  }
  return rows
    .map((row) =>
      row
        .sort((a, b) => a.box.minX - b.box.minX)
        .map(({ content }) => content)
        .join(" "),
    )
    .join("\n");
}

export function writeShapes(
  data: DataTransfer,
  elements: readonly CanvasElement[],
) {
  const text = textOf(elements);
  const visible = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/\n/g, "<br>");
  data.setData("text/plain", text);
  data.setData(
    "text/html",
    `<span data-sketchwiz="${encodeURIComponent(JSON.stringify(elements))}">${visible}</span>`,
  );
}

/** The copied shapes, or null when something else was copied. */
export function readShapes(data: DataTransfer | null): unknown[] | null {
  try {
    const shapes = SHAPES.exec(data?.getData("text/html") ?? "")?.[1];
    if (shapes) {
      const elements: unknown = JSON.parse(decodeURIComponent(shapes));
      return Array.isArray(elements) ? elements : null;
    }
    // How shapes were copied before.
    const text = data?.getData("text/plain").trim() ?? "";
    if (!text.startsWith("{") || !text.includes(TYPE)) return null;
    const old = JSON.parse(text);
    return old.type === TYPE && Array.isArray(old.elements)
      ? old.elements
      : null;
  } catch {
    return null;
  }
}
