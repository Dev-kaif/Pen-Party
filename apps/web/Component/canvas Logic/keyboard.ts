import type { DrawingMode } from "./types";

export const TOOL_KEYS: Record<string, DrawingMode> = {
  v: "select",
  h: "hand",
  r: "rect",
  o: "circle",
  y: "triangle",
  l: "line",
  a: "arrow",
  p: "freehand",
  t: "text",
  e: "eraser",
  x: "precision-eraser",
};

/** Sliders and color inputs keep focus after use but never take typed text. */
export function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLInputElement)
    return !["range", "color", "checkbox", "button", "file"].includes(
      target.type,
    );
  return /^(TEXTAREA|SELECT)$/.test(target.tagName);
}

/** True while a dialog or menu should receive keys instead of the canvas. */
export function isOverlayOpen() {
  return [
    ...document.querySelectorAll(
      '[aria-modal="true"], dialog[open], [role="menu"], [role="dialog"]',
    ),
  ].some((overlay) => !overlay.closest("[data-leaving]"));
}
