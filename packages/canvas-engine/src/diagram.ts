import type { CanvasElement, PathCommand, Point } from "./elements.js";
import { attachPath, withNewIds } from "./connections.js";
import { measureText, type TextElement } from "./text.js";

/** What the AI plans. Positions and sizes are worked out here instead. */
export type DiagramDefinition = {
  layout?: "flow" | "mindmap" | "cycle";
  direction?: "down" | "right";
  title?: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
};
export type DiagramColor =
  "gray" | "blue" | "green" | "amber" | "red" | "purple" | "teal" | "pink";
export type DiagramNode = {
  id: string;
  label: string;
  shape?: "box" | "ellipse" | "diamond";
  color?: DiagramColor;
};
export type DiagramEdge = {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
};

const COLORS: Record<DiagramColor, { stroke: string; fill: string }> = {
  gray: { stroke: "#a1a1aa", fill: "#27272a" },
  blue: { stroke: "#60a5fa", fill: "#172a46" },
  green: { stroke: "#4ade80", fill: "#14311f" },
  amber: { stroke: "#fbbf24", fill: "#3a2a0b" },
  red: { stroke: "#f87171", fill: "#3d1a1d" },
  purple: { stroke: "#a78bfa", fill: "#2a2150" },
  teal: { stroke: "#2dd4bf", fill: "#113230" },
  pink: { stroke: "#f472b6", fill: "#3b1a30" },
};
const BRANCHES: DiagramColor[] = [
  "blue",
  "green",
  "amber",
  "pink",
  "teal",
  "purple",
  "red",
];
const INK = "#f4f4f5";
const LINE = "#a1a1aa";
const NODE_FONT = 18;
const LABEL_FONT = 14;
const WRAP = 190;
const NODE_GAP = 48;
const RANK_GAP = 64;
const LABEL_GAP = 30;

/** A drawn connection, still to be tied to the boxes at its ends. */
type Line = { edge: DiagramEdge; path: ConnectorPath; label?: TextElement };
type ConnectorPath = Extract<CanvasElement, { type: "vectorPath" }>;

type Label = { content: string; width: number; height: number; size: number };
type Box = {
  node: DiagramNode;
  text: Label;
  w: number;
  h: number;
  x: number;
  y: number;
};

const widthOf = (content: string, fontSize: number, fontWeight = "normal") =>
  measureText({
    id: "",
    type: "text",
    x: 0,
    y: 0,
    content,
    fontSize,
    fontWeight,
  } as TextElement);

function wrap(label: string, size: number, limit = WRAP): Label {
  const lines: string[] = [];
  for (const paragraph of label.trim().split(/\n+/)) {
    let line = "";
    for (const word of paragraph
      .split(/\s+/)
      .flatMap((word) => word.match(/.{1,24}/gu) ?? [])) {
      const longer = line ? `${line} ${word}` : word;
      if (line && widthOf(longer, size).width > limit) {
        lines.push(line);
        line = word;
      } else line = longer;
    }
    if (line) lines.push(line);
  }
  const content = lines.join("\n") || " ";
  const { width, height } = widthOf(content, size);
  return { content, width, height, size };
}

function boxFor(node: DiagramNode): Box {
  const text = wrap(node.label, NODE_FONT);
  // The label has to fit inside the slanted or round sides too.
  const [w, h] =
    node.shape === "diamond"
      ? [text.width * 1.6 + 36, text.height * 2.6 + 12]
      : node.shape === "ellipse"
        ? [text.width * 1.35 + 32, text.height * 1.45 + 24]
        : [text.width + 40, text.height + 30];
  return { node, text, w: Math.max(w, 110), h, x: 0, y: 0 };
}

function textElement(
  label: Label,
  x: number,
  y: number,
  color: string,
  extra: Partial<TextElement> = {},
): TextElement {
  const lineHeight = label.height / label.content.split("\n").length;
  return {
    id: "",
    type: "text",
    x,
    // Text is placed by the baseline of its first line.
    y: y - label.height / 2 + lineHeight / 2 + label.size * 0.35,
    content: label.content,
    fontSize: label.size,
    textAlign: "center",
    strokeColor: color,
    ...extra,
  };
}

// Until the end, elements refer to each other by the ids in the plan.
const shapeId = (node: string) => `node:${node}`;
const lineId = (edge: number) => `edge:${edge}`;

function drawBox(box: Box, fallback: DiagramColor, group: string) {
  const { node, text, x, y, w, h } = box;
  const { stroke, fill } = COLORS[node.color ?? fallback];
  const style = {
    id: shapeId(node.id),
    strokeColor: stroke,
    strokeWidth: 2,
    fillColor: fill,
    groupId: group,
  };
  const shape: CanvasElement =
    node.shape === "diamond"
      ? {
          ...style,
          type: "polygon",
          x: 0,
          y: 0,
          points: [
            { x, y: y - h / 2 },
            { x: x + w / 2, y },
            { x, y: y + h / 2 },
            { x: x - w / 2, y },
          ],
        }
      : node.shape === "ellipse"
        ? { ...style, type: "circle", x, y, radiusX: w / 2, radiusY: h / 2 }
        : {
            ...style,
            type: "rectangle",
            x: x - w / 2,
            y: y - h / 2,
            width: w,
            height: h,
          };
  return [shape, textElement(text, x, y, INK, { groupId: group })];
}

function linePath(
  commands: PathCommand[],
  edge: DiagramEdge,
  color = LINE,
  label?: TextElement,
): Line {
  const path: ConnectorPath = {
    id: "",
    type: "vectorPath",
    x: 0,
    y: 0,
    commands,
    strokeColor: color,
    strokeWidth: 2,
    lineCap: "round",
    lineJoin: "round",
    ...(edge.dashed ? { strokeStyle: "dashed" as const } : {}),
  };
  return { edge, path, label };
}

function arrowTip(tip: Point, angle: number): PathCommand[] {
  const side = (offset: number) => ({
    x: tip.x - 11 * Math.cos(angle + offset),
    y: tip.y - 11 * Math.sin(angle + offset),
  });
  return [
    { command: "M", ...side(0.5) },
    { command: "L", x: tip.x, y: tip.y },
    { command: "L", ...side(-0.5) },
  ];
}

/** Moves values as little as possible so each keeps its distance to the next. */
function spread(wanted: number[], distance: (index: number) => number) {
  const offsets = [0];
  for (let i = 1; i < wanted.length; i++)
    offsets.push(offsets[i - 1]! + distance(i - 1));
  const blocks: { sum: number; count: number }[] = [];
  wanted.forEach((value, i) => {
    let block = { sum: value - offsets[i]!, count: 1 };
    let last = blocks[blocks.length - 1];
    while (last && last.sum / last.count > block.sum / block.count) {
      block = { sum: last.sum + block.sum, count: last.count + block.count };
      blocks.pop();
      last = blocks[blocks.length - 1];
    }
    blocks.push(block);
  });
  return blocks
    .flatMap(({ sum, count }) => Array<number>(count).fill(sum / count))
    .map((value, i) => value + offsets[i]!);
}

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** A place in a row: a box, a label, or just room for a line passing by. */
type Slot = {
  box?: Box;
  label?: Label;
  rank: number;
  /** Position and size across the row. */
  u: number;
  su: number;
  /** Size along the direction of flow. */
  sv: number;
  before: Slot[];
  after: Slot[];
};
/** A point on a line, with how much it moves across per step along. */
type Stop = { u: number; v: number; slope: number };
type Run = {
  start: Stop;
  end: Stop;
  label?: Label;
  slot?: Slot;
  /** The line stops at the label instead of at the edge of its row. */
  split?: boolean;
};
type Chain = { edge: DiagramEdge; reversed: boolean; slots: Slot[] };

function rankNodes(ids: string[], edges: DiagramEdge[]) {
  const outgoing = new Map(ids.map((id) => [id, [] as DiagramEdge[]]));
  const incoming = new Set(edges.map((edge) => edge.to));
  for (const edge of edges) outgoing.get(edge.from)!.push(edge);
  const state = new Map<string, "open" | "done">();
  const reversed = new Set<DiagramEdge>();
  const finished: string[] = [];
  const visit = (id: string) => {
    state.set(id, "open");
    for (const edge of outgoing.get(id)!) {
      const seen = state.get(edge.to);
      // An edge back to a step still being followed closes a loop.
      if (seen === "open") reversed.add(edge);
      else if (!seen) visit(edge.to);
    }
    state.set(id, "done");
    finished.push(id);
  };
  for (const id of [
    ...ids.filter((id) => !incoming.has(id)),
    ...ids.filter((id) => incoming.has(id)),
  ])
    if (!state.has(id)) visit(id);

  const order = finished.reverse();
  const forward = edges.map((edge) =>
    reversed.has(edge)
      ? { from: edge.to, to: edge.from }
      : { from: edge.from, to: edge.to },
  );
  const rank = new Map(ids.map((id) => [id, 0]));
  for (const id of order)
    for (const edge of forward)
      if (edge.from === id)
        rank.set(edge.to, Math.max(rank.get(edge.to)!, rank.get(id)! + 1));
  // Starting points sit next to what they lead to.
  for (const id of ids) {
    if (forward.some((edge) => edge.to === id)) continue;
    const next = forward
      .filter((edge) => edge.from === id)
      .map((edge) => rank.get(edge.to)!);
    if (next.length) rank.set(id, Math.min(...next) - 1);
  }
  return { rank, reversed, order };
}

function crossings(rows: Slot[][]) {
  let total = 0;
  for (let r = 0; r + 1 < rows.length; r++) {
    const place = new Map(rows[r + 1]!.map((slot, i) => [slot, i]));
    const links = rows[r]!.flatMap((slot, i) =>
      slot.after.map((next) => [i, place.get(next)!] as const),
    );
    for (let a = 0; a < links.length; a++)
      for (let b = a + 1; b < links.length; b++)
        if ((links[a]![0] - links[b]![0]) * (links[a]![1] - links[b]![1]) < 0)
          total++;
  }
  return total;
}

function layoutFlow(
  boxes: Map<string, Box>,
  edges: DiagramEdge[],
  horizontal: boolean,
) {
  // A box gets one loop to itself, whatever number was asked for.
  const loops = [...boxes.keys()].flatMap((id) => {
    const own = edges.filter((edge) => edge.from === id && edge.to === id);
    const label = own.flatMap((edge) => edge.label ?? []).join(" / ");
    return own.length ? [{ ...own[0]!, label: label || undefined }] : [];
  });
  const links = edges.filter((edge) => edge.from !== edge.to);
  const { rank, reversed, order } = rankNodes([...boxes.keys()], links);
  // Labels get a row of their own between the boxes.
  const step = links.some((edge) => edge.label) ? 2 : 1;
  const at = (u: number, v: number): Point =>
    horizontal ? { x: v, y: u } : { x: u, y: v };
  const across = (size: { width: number; height: number }) =>
    horizontal ? size.height : size.width;
  const along = (size: { width: number; height: number }) =>
    horizontal ? size.width : size.height;

  const rows: Slot[][] = Array.from(
    { length: Math.max(...rank.values()) * step + 1 },
    () => [],
  );
  const addSlot = (slotRank: number, extra: Partial<Slot>) => {
    const slot: Slot = {
      rank: slotRank,
      u: 0,
      su: 8,
      sv: 0,
      before: [],
      after: [],
      ...extra,
    };
    rows[slotRank]!.push(slot);
    return slot;
  };
  const slots = new Map<string, Slot>();
  for (const id of order) {
    const box = boxes.get(id)!;
    const size = { width: box.w, height: box.h };
    slots.set(
      id,
      addSlot(rank.get(id)! * step, {
        box,
        su: across(size),
        sv: along(size),
      }),
    );
  }
  const chains = links.map((edge): Chain => {
    const back = reversed.has(edge);
    const first = slots.get(back ? edge.to : edge.from)!;
    const last = slots.get(back ? edge.from : edge.to)!;
    const chain = [first];
    // Next to the box the edge starts from, where a decision is read.
    const labelRank = back ? last.rank - 1 : first.rank + 1;
    for (let r = first.rank + 1; r < last.rank; r++) {
      const label =
        edge.label && r === labelRank
          ? wrap(edge.label, LABEL_FONT, 140)
          : undefined;
      chain.push(
        addSlot(
          r,
          label ? { label, su: across(label) + 8, sv: along(label) + 8 } : {},
        ),
      );
    }
    chain.push(last);
    for (let i = 0; i + 1 < chain.length; i++) {
      chain[i]!.after.push(chain[i + 1]!);
      chain[i + 1]!.before.push(chain[i]!);
    }
    return { edge, reversed: back, slots: chain };
  });

  let best = rows.map((row) => [...row]);
  let fewest = crossings(rows);
  for (let sweep = 0; sweep < 12 && fewest; sweep++) {
    const down = sweep % 2 === 0;
    const indexes = down
      ? rows.map((_, i) => i)
      : rows.map((_, i) => rows.length - 1 - i);
    for (const index of indexes) {
      const place = new Map<Slot, number>();
      for (const row of [rows[index - 1], rows[index + 1]])
        row?.forEach((slot, i) => place.set(slot, i));
      const row = rows[index]!;
      const key = new Map(
        row.map((slot, i) => {
          const near = down ? slot.before : slot.after;
          return [slot, near.length ? mean(near.map((s) => place.get(s)!)) : i];
        }),
      );
      row.sort((a, b) => key.get(a)! - key.get(b)!);
    }
    const count = crossings(rows);
    if (count < fewest) {
      fewest = count;
      best = rows.map((row) => [...row]);
    }
  }

  const loopRoom = new Map<Slot, number>();
  for (const edge of loops) {
    const slot = slots.get(edge.from)!;
    const label = edge.label ? wrap(edge.label, LABEL_FONT, 140) : undefined;
    loopRoom.set(slot, 34 + (label ? across(label) + 12 : 0));
  }
  const place = (row: Slot[], wanted: number[]) => {
    spread(wanted, (i) => {
      const a = row[i]!;
      const b = row[i + 1]!;
      return (
        (a.su + b.su) / 2 +
        (a.box && b.box ? NODE_GAP : 24) +
        (loopRoom.get(a) ?? 0)
      );
    }).forEach((u, i) => (row[i]!.u = u));
  };
  for (const row of best)
    place(
      row,
      row.map(() => 0),
    );
  for (let pass = 0; pass < 24; pass++) {
    const down = pass % 2 === 0;
    const both = pass >= 16;
    for (const row of down ? best : [...best].reverse())
      place(
        row,
        row.map((slot) => {
          const near = both
            ? [...slot.before, ...slot.after]
            : down
              ? slot.before
              : slot.after;
          return near.length ? mean(near.map((s) => s.u)) : slot.u;
        }),
      );
  }

  let v = 0;
  const bands = best.map((row) => {
    const size = Math.max(0, ...row.map((slot) => slot.sv));
    const band = { start: v, middle: v + size / 2, end: v + size };
    v = band.end + (step === 2 ? LABEL_GAP : RANK_GAP);
    return band;
  });
  for (const slot of slots.values())
    Object.assign(slot.box!, at(slot.u, bands[slot.rank]!.middle));

  // Lines that share a side of a box leave from separate spots.
  const ports = new Map<string, number>();
  const chainIds = new Map(chains.map((chain, i) => [chain, i]));
  for (const slot of slots.values())
    for (const leaving of [true, false]) {
      const mine = chains
        .filter(
          (chain) => (leaving ? chain.slots[0] : chain.slots.at(-1)) === slot,
        )
        .sort((a, b) =>
          leaving
            ? a.slots[1]!.u - b.slots[1]!.u
            : a.slots.at(-2)!.u - b.slots.at(-2)!.u,
        );
      const room = Math.min(slot.su * 0.5, (mine.length - 1) * 26);
      mine.forEach((chain, i) =>
        ports.set(
          `${chainIds.get(chain)}:${leaving}`,
          mine.length > 1 ? -room / 2 + (i * room) / (mine.length - 1) : 0,
        ),
      );
    }
  /** How far the outline is from the middle of its box at an offset. */
  const reach = (slot: Slot, offset: number) => {
    const part = Math.min(1, Math.abs(offset) / (slot.su / 2));
    const shape = slot.box!.node.shape;
    return (
      (slot.sv / 2) *
      (shape === "diamond"
        ? 1 - part
        : shape === "ellipse"
          ? Math.sqrt(1 - part * part)
          : 1)
    );
  };

  // What lines have to stay clear of.
  const obstacles = best.flat().flatMap((slot) =>
    slot.box || slot.label
      ? [
          {
            slot,
            u: slot.u,
            v: bands[slot.rank]!.middle,
            su: slot.su / 2,
            sv: slot.sv / 2,
          },
        ]
      : [],
  );
  const curve = (from: Stop, to: Stop) => {
    const half = (from.v + to.v) / 2;
    return [
      from,
      { u: from.u + from.slope * (half - from.v), v: half },
      { u: to.u - to.slope * (to.v - half), v: half },
      to,
    ] as const;
  };
  const isClear = (from: Stop, to: Stop, chain: Chain) => {
    const [a, b, c, d] = curve(from, to);
    const steps = Math.max(12, Math.ceil((d.v - a.v) / 8));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = 1 - t;
      const mix = (key: "u" | "v") =>
        r ** 3 * a[key] +
        3 * r * r * t * b[key] +
        3 * r * t * t * c[key] +
        t ** 3 * d[key];
      const u = mix("u");
      const v = mix("v");
      for (const item of obstacles) {
        // A line touches its own boxes, but does not run into them.
        const room = chain.slots.includes(item.slot) ? -2 : 8;
        if (
          Math.abs(u - item.u) < item.su + room &&
          Math.abs(v - item.v) < item.sv + room
        )
          return false;
      }
    }
    return true;
  };

  const lines: Line[] = [];
  chains.forEach((chain, index) => {
    // Straight runs through the rows, joined by curves in the gaps.
    const runs = chain.slots.map((slot, i): Run => {
      const band = bands[slot.rank]!;
      if (i === 0 || i === chain.slots.length - 1) {
        const offset = ports.get(`${index}:${i === 0}`)!;
        const u = slot.u + offset;
        const edge = reach(slot, offset) * (i === 0 ? 1 : -1);
        const outline = { u, v: band.middle + edge, slope: 0 };
        const outside = { u, v: i === 0 ? band.end : band.start, slope: 0 };
        return i === 0
          ? { start: outline, end: outside }
          : { start: outside, end: outline };
      }
      return {
        start: { u: slot.u, v: band.start, slope: 0 },
        end: { u: slot.u, v: band.end, slope: 0 },
        label: slot.label,
        slot,
      };
    });
    // Rows that are only passed are skipped where nothing is in the way.
    const kept = [runs[0]!];
    for (let i = 0; i < runs.length - 1;) {
      let next = i + 1;
      for (let far = next; far < runs.length; far++) {
        if (isClear(runs[i]!.end, runs[far]!.start, chain)) next = far;
        if (runs[far]!.label) break;
      }
      kept.push(runs[next]!);
      i = next;
    }
    let text: TextElement | undefined;
    // Lines pass a label at the angle they are already going.
    kept.forEach((run, i) => {
      if (!run.label) return;
      const { middle } = bands[run.slot!.rank]!;
      const height = run.slot!.sv / 2;
      const { end: before } = kept[i - 1]!;
      const { start: after } = kept[i + 1]!;
      const pass = (slope: number) => ({
        start: { u: run.slot!.u - slope * height, v: middle - height, slope },
        end: { u: run.slot!.u + slope * height, v: middle + height, slope },
      });
      const limit = (run.slot!.su / 2 + 6) / height;
      const angled = pass(
        Math.max(
          -limit,
          Math.min(limit, (after.u - before.u) / (after.v - before.v)),
        ),
      );
      if (
        isClear(before, angled.start, chain) &&
        isClear(angled.end, after, chain)
      )
        Object.assign(run, angled, { split: true });
      const spot = at(run.slot!.u, middle);
      text = textElement(run.label, spot.x, spot.y, "#d4d4d8");
    });

    const back = chain.reversed;
    const commands: PathCommand[] = [];
    const move = ({ u, v }: Stop) =>
      commands.push({ command: "M", ...at(u, v) });
    const line = (from: Stop, to: Stop) => {
      if (Math.abs(to.v - from.v) > 0.5)
        commands.push({ command: "L", ...at(to.u, to.v) });
    };
    let previous: Stop | undefined;
    for (const run of back ? [...kept].reverse() : kept) {
      const start = back ? run.end : run.start;
      const end = back ? run.start : run.end;
      if (!previous) move(start);
      else if (Math.abs(previous.u - start.u) < 0.5 && !start.slope)
        line(previous, start);
      else {
        const [, one, two] = back
          ? [...curve(start, previous)].reverse()
          : curve(previous, start);
        const a = at(one!.u, one!.v);
        const b = at(two!.u, two!.v);
        commands.push({
          command: "C",
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          ...at(start.u, start.v),
        });
      }
      if (!run.label) line(start, end);
      else if (run.split) move(end);
      else {
        // Straight up to the label, then on from its other side.
        const { middle } = bands[run.slot!.rank]!;
        const height = (run.slot!.sv / 2) * (back ? -1 : 1);
        line(start, { ...start, v: middle - height });
        move({ ...start, v: middle + height });
        line({ ...start, v: middle + height }, end);
      }
      previous = end;
    }
    const tip = at(previous!.u, previous!.v);
    const angle = (horizontal ? 0 : Math.PI / 2) + (back ? Math.PI : 0);
    lines.push(
      linePath([...commands, ...arrowTip(tip, angle)], chain.edge, LINE, text),
    );
  });
  for (const edge of loops) {
    const slot = slots.get(edge.from)!;
    const { middle } = bands[slot.rank]!;
    const offset = Math.min(10, slot.sv / 4);
    const inset =
      slot.box!.node.shape === "diamond"
        ? (slot.su / 2) * (1 - offset / (slot.sv / 2))
        : slot.box!.node.shape === "ellipse"
          ? (slot.su / 2) * Math.sqrt(1 - (offset / (slot.sv / 2)) ** 2)
          : slot.su / 2;
    const start = at(slot.u + inset, middle - offset);
    const end = at(slot.u + inset, middle + offset);
    const one = at(slot.u + slot.su / 2 + 40, middle - offset * 2);
    const two = at(slot.u + slot.su / 2 + 40, middle + offset * 2);
    let text: TextElement | undefined;
    if (edge.label) {
      const label = wrap(edge.label, LABEL_FONT, 140);
      const spot = at(slot.u + slot.su / 2 + 38 + across(label) / 2, middle);
      text = textElement(label, spot.x, spot.y, "#d4d4d8");
    }
    lines.push(
      linePath(
        [
          { command: "M", ...start },
          { command: "C", x1: one.x, y1: one.y, x2: two.x, y2: two.y, ...end },
          ...arrowTip(end, Math.atan2(end.y - two.y, end.x - two.x)),
        ],
        edge,
        LINE,
        text,
      ),
    );
  }
  return { lines };
}

/** Children by parent when the edges form one tree, otherwise null. */
function treeOf(ids: string[], edges: DiagramEdge[]) {
  const children = new Map(ids.map((id) => [id, [] as string[]]));
  const parents = new Set<string>();
  for (const edge of edges) {
    if (edge.label || edge.dashed || parents.has(edge.to)) return null;
    parents.add(edge.to);
    children.get(edge.from)!.push(edge.to);
  }
  const roots = ids.filter((id) => !parents.has(id));
  if (roots.length !== 1) return null;
  const seen = new Set<string>();
  const queue = [roots[0]!];
  while (queue.length) {
    const id = queue.pop()!;
    seen.add(id);
    queue.push(...children.get(id)!);
  }
  return seen.size === ids.length ? { root: roots[0]!, children } : null;
}

function layoutMindmap(
  boxes: Map<string, Box>,
  { root, children }: NonNullable<ReturnType<typeof treeOf>>,
) {
  const gap = 18;
  const heights = new Map<string, number>();
  const heightOf = (id: string): number => {
    const inner = children.get(id)!.map(heightOf);
    const height = Math.max(
      boxes.get(id)!.h,
      inner.reduce((sum, value) => sum + value, 0) + gap * (inner.length - 1),
    );
    heights.set(id, height);
    return height;
  };
  heightOf(root);
  const lines: Line[] = [];
  const colors = new Map<string, DiagramColor>([[root, "purple"]]);
  const placeSide = (parent: string, ids: string[], side: 1 | -1) => {
    const from = boxes.get(parent)!;
    let y =
      from.y -
      (ids.reduce((sum, id) => sum + heights.get(id)!, 0) +
        gap * (ids.length - 1)) /
        2;
    for (const id of ids) {
      const box = boxes.get(id)!;
      box.x = from.x + side * (from.w / 2 + 70 + box.w / 2);
      box.y = y + heights.get(id)! / 2;
      y += heights.get(id)! + gap;
      if (parent !== root) colors.set(id, colors.get(parent)!);
      const start = { x: from.x + (side * from.w) / 2, y: from.y };
      const end = { x: box.x - (side * box.w) / 2, y: box.y };
      const middle = (start.x + end.x) / 2;
      lines.push(
        linePath(
          [
            { command: "M", ...start },
            {
              command: "C",
              x1: middle,
              y1: start.y,
              x2: middle,
              y2: end.y,
              ...end,
            },
          ],
          { from: parent, to: id },
          COLORS[box.node.color ?? colors.get(id)!].stroke,
        ),
      );
      placeSide(id, children.get(id)!, side);
    }
  };
  const main = children.get(root)!;
  main.forEach((id, i) => colors.set(id, BRANCHES[i % BRANCHES.length]!));
  const total = main.reduce((sum, id) => sum + heights.get(id)!, 0);
  let half = 0;
  let split = 0;
  while (split < main.length && half < total / 2)
    half += heights.get(main[split++]!)!;
  placeSide(root, main.slice(0, split), 1);
  placeSide(root, main.slice(split), -1);
  return { lines, colors };
}

/** Edges in order around the ring when they form exactly one, else null. */
function ringOf(ids: string[], edges: DiagramEdge[]) {
  if (ids.length < 3 || edges.length !== ids.length) return null;
  const next = new Map(edges.map((edge) => [edge.from, edge]));
  const ring: DiagramEdge[] = [];
  let id = ids[0]!;
  do {
    const edge = next.get(id);
    if (!edge) return null;
    ring.push(edge);
    id = edge.to;
  } while (id !== ids[0] && ring.length <= ids.length);
  return ring.length === ids.length ? ring : null;
}

function layoutCycle(boxes: Map<string, Box>, ring: DiagramEdge[]) {
  const turn = (Math.PI * 2) / ring.length;
  const labels = ring.map((edge) =>
    edge.label ? wrap(edge.label, LABEL_FONT, 140) : null,
  );
  const members = ring.map((edge) => boxes.get(edge.from)!);
  const spot = (angle: number, radius: number) => ({
    x: Math.sin(angle) * radius,
    y: -Math.cos(angle) * radius,
  });
  let radius = 90;
  let labelSpots: Point[] = [];
  for (; radius < 6000; radius += 15) {
    members.forEach((box, i) => Object.assign(box, spot(i * turn, radius)));
    labelSpots = labels.map((label, i) => {
      if (!label) return { x: 0, y: 0 };
      const angle = (i + 0.5) * turn;
      const reach =
        (Math.abs(Math.sin(angle)) * label.width +
          Math.abs(Math.cos(angle)) * label.height) /
        2;
      return spot(angle, radius + reach + 12);
    });
    const areas = [
      ...members.map((box) => ({ ...box, room: 26 })),
      ...labels.flatMap((label, i) =>
        label
          ? [{ ...labelSpots[i]!, w: label.width, h: label.height, room: 5 }]
          : [],
      ),
    ];
    const clash = areas.some((a, i) =>
      areas
        .slice(i + 1)
        .some(
          (b) =>
            Math.abs(a.x - b.x) < (a.w + b.w) / 2 + a.room + b.room &&
            Math.abs(a.y - b.y) < (a.h + b.h) / 2 + a.room + b.room,
        ),
    );
    if (!clash) break;
  }
  const inside = (box: Box, point: Point, room: number) =>
    Math.abs(point.x - box.x) < box.w / 2 + room &&
    Math.abs(point.y - box.y) < box.h / 2 + room;
  const lines = ring.map((edge, i) => {
    const from = members[i]!;
    const to = members[(i + 1) % members.length]!;
    let start = i * turn;
    let end = (i + 1) * turn;
    const nudge = 1 / radius;
    while (start < end && inside(from, spot(start, radius), 4)) start += nudge;
    while (end > start && inside(to, spot(end, radius), 6)) end -= nudge;
    const pieces = Math.max(1, Math.ceil((end - start) / 0.5));
    const part = (end - start) / pieces;
    const handle = (4 / 3) * Math.tan(part / 4) * radius;
    const commands: PathCommand[] = [{ command: "M", ...spot(start, radius) }];
    for (let k = 0; k < pieces; k++) {
      const a = start + k * part;
      const b = a + part;
      const p = spot(a, radius);
      const q = spot(b, radius);
      commands.push({
        command: "C",
        x1: p.x + Math.cos(a) * handle,
        y1: p.y + Math.sin(a) * handle,
        x2: q.x - Math.cos(b) * handle,
        y2: q.y - Math.sin(b) * handle,
        ...q,
      });
    }
    const label = labels[i];
    return linePath(
      [...commands, ...arrowTip(spot(end, radius), end)],
      edge,
      LINE,
      label
        ? textElement(label, labelSpots[i]!.x, labelSpots[i]!.y, "#d4d4d8")
        : undefined,
    );
  });
  return { lines };
}

/**
 * Turns a plan of boxes and connections into canvas elements. Mind maps and
 * cycles whose connections do not fit that form are drawn as a flow instead.
 */
export function layoutDiagram(
  diagram: DiagramDefinition,
  createId: () => string = () => crypto.randomUUID(),
): CanvasElement[] {
  const boxes = new Map(diagram.nodes.map((node) => [node.id, boxFor(node)]));
  const edges = diagram.edges.filter(
    (edge) => boxes.has(edge.from) && boxes.has(edge.to),
  );
  if (!boxes.size) return [];
  const ids = [...boxes.keys()];
  const tree = diagram.layout === "mindmap" ? treeOf(ids, edges) : null;
  const ring = diagram.layout === "cycle" ? ringOf(ids, edges) : null;
  let colors: Map<string, DiagramColor> | undefined;
  let lines: Line[];
  if (tree) {
    const map = layoutMindmap(boxes, tree);
    colors = map.colors;
    lines = map.lines;
  } else if (ring) lines = layoutCycle(boxes, ring).lines;
  else lines = layoutFlow(boxes, edges, diagram.direction === "right").lines;

  const all = [...boxes.values()];
  const shapes = all.flatMap((box) =>
    drawBox(box, colors?.get(box.node.id) ?? "blue", createId()),
  );
  const shapeOf = (node: string) =>
    shapes.find((shape) => shape.id === shapeId(node))!;
  const texts = lines.flatMap(({ label }, i) =>
    label ? [{ ...label, connectorId: lineId(i) }] : [],
  );
  const elements: CanvasElement[] = [
    ...lines.map(({ edge, path }, i) => ({
      ...attachPath(path, shapeOf(edge.from), shapeOf(edge.to)),
      id: lineId(i),
    })),
    ...shapes,
    ...texts,
  ];
  if (diagram.title?.trim()) {
    const title = wrap(diagram.title, 26, 640);
    const left = Math.min(...all.map((box) => box.x - box.w / 2));
    const right = Math.max(...all.map((box) => box.x + box.w / 2));
    const top = Math.min(
      ...all.map((box) => box.y - box.h / 2),
      ...texts.map((text) => (text.y ?? 0) - LABEL_FONT),
    );
    elements.push(
      textElement(title, (left + right) / 2, top - 36 - title.height / 2, INK, {
        fontWeight: "bold",
      }),
    );
  }
  return withNewIds(elements, createId);
}
