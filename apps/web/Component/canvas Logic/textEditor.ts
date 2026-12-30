import {
  TEXT_LINE_HEIGHT,
  centerOf,
  fontOf,
  fontSizeOf,
  geometryBoundsOf,
  measureText,
  type Camera,
  type CanvasElement,
} from "@repo/canvas-engine";

type TextElement = Extract<CanvasElement, { type: "text" }>;

/**
 * A real textarea laid exactly over the canvas text, so typing, pasting,
 * selection, spell check, IME input and mobile keyboards all work natively.
 */
export class TextEditor {
  private input: HTMLTextAreaElement | null = null;
  private element: TextElement | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private camera: Camera,
    private onCommit: (element: TextElement, content: string) => void,
  ) {}

  get editingId() {
    return this.element?.id ?? null;
  }

  open(element: TextElement) {
    this.commit();
    this.element = element;
    const input = document.createElement("textarea");
    input.value = element.content;
    input.rows = 1;
    input.wrap = "off";
    input.setAttribute("aria-label", "Canvas text");
    Object.assign(input.style, {
      position: "fixed",
      zIndex: "10",
      margin: "0",
      padding: "0",
      border: "0",
      outline: "none",
      resize: "none",
      overflow: "hidden",
      background: "transparent",
      whiteSpace: "pre",
      color: element.fillColor ?? element.strokeColor ?? "#fff",
      caretColor: "#818cf8",
      opacity: String(element.opacity ?? 1),
    });
    input.addEventListener("input", () => this.layout());
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      // Enter also confirms an IME suggestion, which must not close the editor.
      if (event.isComposing) return;
      if (
        event.key === "Escape" ||
        (event.key === "Enter" && (event.metaKey || event.ctrlKey))
      ) {
        event.preventDefault();
        this.commit();
      }
    });
    input.addEventListener("blur", () => this.commit());
    this.input = input;
    (this.canvas.parentElement ?? document.body).append(input);
    this.layout();
    input.focus({ preventScroll: true });
    if (element.content) input.select();
  }

  /** Follows the camera; called for every rendered frame while open. */
  layout() {
    if (!this.input || !this.element) return;
    const element = { ...this.element, content: this.input.value };
    const { zoom } = this.camera;
    const fontSize = fontSizeOf(element);
    const size = measureText(element);
    const context = this.canvas.getContext("2d")!;
    context.save();
    context.font = fontOf(element);
    const metrics = context.measureText("M");
    context.restore();
    const ascent = metrics.fontBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent;
    // Where the browser puts the first baseline inside a line box.
    const baseline =
      (fontSize * TEXT_LINE_HEIGHT - (ascent + descent)) / 2 + ascent;
    const left = geometryBoundsOf(element).minX;
    const top = element.y - baseline;
    const rect = this.canvas.getBoundingClientRect();
    const screen = this.camera.worldToScreen(left, top);
    const center = centerOf(geometryBoundsOf(this.element));
    Object.assign(this.input.style, {
      left: `${rect.left + screen.x}px`,
      top: `${rect.top + screen.y}px`,
      // Room for the caret, and for the next character before it is measured.
      width: `${(size.width + fontSize) * zoom}px`,
      height: `${size.height * zoom}px`,
      font: fontOf({ ...element, fontSize: fontSize * zoom }),
      lineHeight: String(TEXT_LINE_HEIGHT),
      transformOrigin: `${(center.x - left) * zoom}px ${(center.y - top) * zoom}px`,
      transform: element.rotation ? `rotate(${element.rotation}rad)` : "",
    });
  }

  commit() {
    const { input, element } = this;
    if (!input || !element) return false;
    // Cleared first: removing a focused input fires blur, which calls this again.
    this.input = null;
    this.element = null;
    const content = input.value.replace(/\s+$/, "");
    input.remove();
    this.onCommit(element, content);
    return true;
  }
}
