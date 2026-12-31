import type { CanvasElement, Point } from "@repo/canvas-engine";

const INK = "#ffffff"; // Shown dark on light backgrounds.
const NOTE = "#ffeb3b";
/** See-through, so the text on it reads on light and dark alike. */
const NOTE_FILL = "#ffeb3b4d";

type Place = [number, number];
type Flow = [number, number, number];

/** Where each part goes: side by side on wide screens, stacked on phones. */
const WIDE = {
  size: [760, 460] as Place,
  notes: [
    [0, 30],
    [142, 42],
    [42, 184],
  ] as Place[],
  signUp: [346, 33, 128] as Flow,
  canvas: [560, 33, 150] as Flow,
  invite: [560, 176, 150] as Flow,
  chart: [346, 240] as Place,
  sum: [560, 400] as Place,
};
const TALL: typeof WIDE = {
  size: [350, 670],
  notes: [
    [0, 30],
    [142, 42],
    [71, 184],
  ],
  signUp: [0, 340, 120],
  canvas: [200, 340, 150],
  invite: [200, 440, 150],
  chart: [0, 430],
  sum: [50, 670],
};

/** A small finished board, to show what a canvas can hold. */
export function exampleCanvas(center: Point, tall = false): CanvasElement[] {
  const layout = tall ? TALL : WIDE;
  const elements: CanvasElement[] = [];
  const at = (x: number, y: number) => ({
    x: center.x - layout.size[0] / 2 + x,
    y: center.y - layout.size[1] / 2 + y,
  });
  const id = () => crypto.randomUUID();
  const stroke = { strokeColor: INK, strokeWidth: 3 };
  const text = (
    content: string,
    x: number,
    y: number,
    fontSize: number,
    groupId?: string,
  ) =>
    elements.push({
      id: id(),
      type: "text",
      ...at(x, y),
      content,
      fontSize,
      strokeColor: INK,
      groupId,
    });
  const box = (
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    note = false,
  ) => {
    const shape = id();
    const groupId = id();
    elements.push({
      id: shape,
      type: "rectangle",
      ...at(x, y),
      width,
      height,
      ...stroke,
      groupId,
      ...(note
        ? { strokeColor: NOTE, fillColor: NOTE_FILL, strokeWidth: 2 }
        : {}),
    });
    const lines = label.split("\n").length;
    text(label, x + 18, y + height / 2 - (lines - 1) * 13 + 7, 21, groupId);
    return { shape, x, y, width, height };
  };
  const arrow = (
    from: ReturnType<typeof box>,
    to: ReturnType<typeof box>,
    start: [number, number],
    end: [number, number],
  ) => {
    const point = (b: typeof from, [fx, fy]: [number, number]) =>
      at(b.x + b.width * fx, b.y + b.height * fy);
    const a = point(from, start);
    const b = point(to, end);
    elements.push({
      id: id(),
      type: "arrow",
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      ...stroke,
      startBinding: { id: from.shape, x: start[0], y: start[1] },
      endBinding: { id: to.shape, x: end[0], y: end[1] },
    });
  };

  text("Launch plan", 0, 0, 34);
  ["Who is it\nfor?", "Try it with\none class", "Ship by\nMarch"].forEach(
    (label, i) => box(...layout.notes[i]!, 128, 128, label, true),
  );
  const flow = ([x, y, width]: Flow, label: string) =>
    box(x, y, width, 66, label);
  const signUp = flow(layout.signUp, "Sign up");
  const canvas = flow(layout.canvas, "New canvas");
  const invite = flow(layout.invite, "Invite team");
  arrow(signUp, canvas, [1, 0.5], [0, 0.5]);
  arrow(canvas, invite, [0.5, 1], [0.5, 0]);

  const chart = id();
  const [left, top] = layout.chart;
  const floor = top + 190;
  const line = (x: number, y: number, x2: number, y2: number) => {
    const a = at(x, y);
    const b = at(x2, y2);
    elements.push({
      id: id(),
      type: "line",
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      ...stroke,
      groupId: chart,
    });
  };
  line(left, top, left, floor);
  line(left, floor, left + 180, floor);
  [62, 104, 158].forEach((height, i) =>
    elements.push({
      id: id(),
      type: "rectangle",
      ...at(left + 26 + i * 50, floor - height),
      width: 34,
      height,
      ...stroke,
      fillColor: NOTE,
      groupId: chart,
    }),
  );
  text("3 × 240 + 90 = 810", ...layout.sum, 28);
  return elements;
}
