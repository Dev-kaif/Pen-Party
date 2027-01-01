import test from "node:test";
import assert from "node:assert/strict";
import {
  Scene,
  boundsOf,
  centerOf,
  compileSvg,
  createPlotTrace,
  cutElement,
  freehandPathData,
  exportSvg,
  geometryBoundsOf,
  frameHandles,
  hitFrameHandle,
  hitTest,
  moveEndpoint,
  resizeFrame,
  resizeInFrame,
  rotatePoint,
  selectionFrame,
  splitPlotTrace,
  sweptIntersects,
} from "../dist/index.js";

const near = (actual, expected, message) =>
  assert.ok(
    Math.abs(actual - expected) < 1e-6,
    `${message ?? "value"}: ${actual} is not ${expected}`,
  );
const rect = (extra = {}) => ({
  id: "r",
  type: "rectangle",
  x: 0,
  y: 0,
  width: 200,
  height: 100,
  strokeColor: "#ffffff",
  strokeWidth: 2,
  ...extra,
});

test("erasing inside an empty frame leaves the frame alone", () => {
  const inside = [
    { x: 80, y: 50 },
    { x: 120, y: 50 },
  ];
  assert.equal(sweptIntersects(rect(), inside, 5), false);
  assert.equal(
    sweptIntersects(rect({ fillColor: "#ff0000" }), inside, 5),
    true,
  );
  assert.equal(sweptIntersects(rect(), [{ x: 0, y: 50 }], 5), true);
});

test("the eraser and pointer follow rotated elements", () => {
  const upright = rect({ rotation: Math.PI / 2 });
  // Rotated about (100, 50), the right edge is now the bottom edge at y = 150.
  assert.equal(sweptIntersects(upright, [{ x: 100, y: 150 }], 3), true);
  assert.equal(sweptIntersects(upright, [{ x: 200, y: 50 }], 3), false);
  assert.equal(hitTest(upright, 100, 150, 3), true);
  assert.equal(hitTest(upright, 200, 50, 3), false);
});

test("filled shapes are selectable from the inside, hollow ones are not", () => {
  const circle = {
    id: "c",
    type: "circle",
    x: 0,
    y: 0,
    radiusX: 50,
    radiusY: 50,
  };
  assert.equal(hitTest(circle, 0, 0), false);
  assert.equal(hitTest({ ...circle, fillColor: "#123456" }, 0, 0), true);
});

test("precise erasing cuts outlines and leaves solid content alone", () => {
  const line = {
    id: "l",
    type: "arrow",
    x1: 0,
    y1: 0,
    x2: 100,
    y2: 0,
    strokeWidth: 2,
  };
  const pieces = cutElement(line, [{ x: 50, y: 0 }], 5);
  assert.deepEqual(
    pieces.map((piece) => piece.type),
    ["line", "arrow"],
  );
  assert.ok(pieces[0].x2 < 46 && pieces[1].x1 > 54);
  assert.equal(
    cutElement(
      { id: "t", type: "text", x: 0, y: 0, content: "hi" },
      [{ x: 0, y: 0 }],
      5,
    ),
    null,
  );
});

test("resizing keeps polygons and rotated elements anchored", () => {
  const polygon = {
    id: "p",
    type: "polygon",
    x: 100,
    y: 100,
    points: [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 0, y: 50 },
    ],
  };
  const frame = selectionFrame([polygon]);
  const target = resizeFrame(
    frame,
    "se",
    { x: 150, y: 150 },
    { x: 200, y: 200 },
  );
  const bounds = geometryBoundsOf(resizeInFrame(polygon, frame, target));
  near(bounds.minX, 100);
  near(bounds.maxX, 200);
  near(bounds.maxY, 200);

  const tilted = rect({ rotation: 0.7 });
  const tiltedFrame = selectionFrame([tilted]);
  const corner = (element) => {
    const box = geometryBoundsOf(element);
    return rotatePoint(
      { x: box.minX, y: box.minY },
      centerOf(box),
      element.rotation,
    );
  };
  const resized = resizeInFrame(
    tilted,
    tiltedFrame,
    resizeFrame(tiltedFrame, "se", { x: 0, y: 0 }, { x: 40, y: 25 }),
  );
  near(corner(resized).x, corner(tilted).x, "opposite corner x");
  near(corner(resized).y, corner(tilted).y, "opposite corner y");
});

test("lines expose their endpoints", () => {
  const line = { id: "l", type: "line", x1: 0, y1: 0, x2: 100, y2: 0 };
  const frame = selectionFrame([line]);
  assert.equal(hitFrameHandle(frame, { x: 100, y: 0 }), "end");
  const moved = moveEndpoint(line, "end", { x: 60, y: 80 });
  assert.deepEqual([moved.x1, moved.y1, moved.x2, moved.y2], [0, 0, 60, 80]);
});

test("handles are easy to hit at every zoom, and corners win", () => {
  const frame = selectionFrame([
    rect({ x: 0, y: 0, width: 4000, height: 4000 }),
  ]);
  for (const zoom of [0.1, 1, 4]) {
    const [nw] = frameHandles(frame, zoom);
    const at = (dx, dy, touch) =>
      hitFrameHandle(
        frame,
        { x: nw.x + dx / zoom, y: nw.y + dy / zoom },
        zoom,
        touch,
      );
    assert.equal(at(-11.9, -11.9), "nw");
    assert.equal(at(-12.1, 0), null);
    assert.equal(at(-21.9, -21.9, true), "nw");
    assert.equal(at(-22.1, 0, true), null);
    near((frame.bounds.minX - (frame.outset ?? 0) - nw.x) * zoom, 8);
  }
  // On a small shape the rotate area overlaps both top corners.
  const small = selectionFrame([rect({ x: 0, y: 0, width: 10, height: 10 })]);
  const [, ne, , , rotate] = frameHandles(small);
  const between = { x: ne.x, y: (ne.y + rotate.y) / 2 - 2 };
  assert.equal(hitFrameHandle(small, between, 1, true), "ne");
  assert.equal(hitFrameHandle(small, rotate), "rotate");
});

test("handles turn with a rotated shape", () => {
  const frame = selectionFrame([rect({ rotation: Math.PI / 4 })]);
  const [nw] = frameHandles(frame);
  const along = rotatePoint({ x: -11, y: -11 }, { x: 0, y: 0 }, Math.PI / 4);
  assert.equal(
    hitFrameHandle(frame, { x: nw.x + along.x, y: nw.y + along.y }),
    "nw",
  );
});

test("multi-line text has multi-line bounds", () => {
  const text = (content) =>
    boundsOf({ id: "t", type: "text", x: 0, y: 0, content, fontSize: 20 });
  const one = text("a");
  const three = text("a\nb\nc");
  near(three.maxY - one.maxY, 48);
});

test("exports pen strokes, text and offset paths, and can import them again", () => {
  const svg = exportSvg([
    {
      id: "f",
      type: "freehand",
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 20, y: 0 },
      ],
      strokeColor: "#ffffff",
      strokeWidth: 4,
    },
    {
      id: "t",
      type: "text",
      x: 5,
      y: 40,
      content: "a < b\nsecond",
      strokeColor: "#ffffff",
      fontSize: 20,
    },
    {
      id: "v",
      type: "vectorPath",
      x: 300,
      y: 0,
      commands: [
        { command: "M", x: 0, y: 0 },
        { command: "L", x: 10, y: 10 },
      ],
      strokeColor: "#ffffff",
    },
    rect({ strokeStyle: "dashed" }),
  ]);
  assert.match(svg, /M300 0 L310 10/);
  assert.match(svg, /a &lt; b/);
  const { elements } = compileSvg(svg);
  assert.equal(elements.length, 5);
  assert.equal(elements.at(-1).strokeStyle, "dashed");
});

test("scene bounds and layer order stay current", () => {
  const scene = new Scene();
  assert.equal(scene.contentBounds(), null);
  scene.set(rect());
  scene.set(rect({ id: "top", x: 500, order: 7 }));
  assert.equal(scene.contentBounds().maxX, 701);
  assert.equal(scene.nextTopOrder(), 8);
  scene.delete("top");
  assert.equal(scene.contentBounds().maxX, 201);
});

function plot(mode, expressions, domain = [-10, 10]) {
  return {
    id: "plot",
    type: "mathematical",
    x: 0,
    y: 0,
    definition: {
      schemaVersion: 1,
      mode,
      expressions,
      variables: {},
      domain,
      settings: { scale: 30 },
    },
  };
}

test("a pen stroke that goes back over itself has no hole", () => {
  // How often the outlines go around a point. It is filled unless that is 0.
  const winding = (path, x, y) => {
    let sum = 0;
    for (const part of path.split("M").slice(1)) {
      const arc = part.match(/^([-\d.]+) ([-\d.]+)A([-\d.]+)/)?.slice(1);
      if (arc) {
        const [right, middle, radius] = arc.map(Number);
        sum -= Math.hypot(x - right + radius, y - middle) < radius ? 1 : 0;
        continue;
      }
      const points = [...part.matchAll(/([-\d.]+) ([-\d.]+)(?=[LQZ])/g)].map(
        ([, px, py]) => [Number(px), Number(py)],
      );
      points.forEach(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length];
        const side = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
        if (ay <= y && by > y && side > 0) sum++;
        else if (ay > y && by <= y && side < 0) sum--;
      });
    }
    return sum;
  };
  const down = Array.from({ length: 21 }, (_, i) => ({ x: 0, y: i * 3 }));
  const narrow = [0, 1, 2, 3, 4].map((i) => ({
    x: 1.5 - 1.5 * Math.cos((i * Math.PI) / 4),
    y: 60 + 1.5 * Math.sin((i * Math.PI) / 4),
  }));
  for (const turn of [[], [down.at(-1)], narrow]) {
    const up = down.map(({ y }) => ({ x: 3 + y / 30, y: 60 - y }));
    const stroke = [...down, ...turn, ...up];
    const path = freehandPathData(stroke, 8);
    // Everything that is well within half the width of the stroke.
    for (const { x, y } of stroke)
      for (const dx of [-2, -1, 0.01, 1, 2])
        assert.notEqual(winding(path, x + dx, y + 0.01), 0, `${x + dx}, ${y}`);
  }
});

test("a plot is traced in order, from nothing to the whole curve", () => {
  const trace = createPlotTrace(plot("cartesian", ["sin(x)"]));
  assert.equal(splitPlotTrace(trace, 0).drawn.length, 0);
  let last = -Infinity;
  for (const progress of [0.1, 0.4, 0.7, 0.99]) {
    const { tip, drawn, ahead } = splitPlotTrace(trace, progress);
    assert.ok(tip.x > last);
    last = tip.x;
    assert.deepEqual(drawn.at(-1).at(-1), ahead[0][0]);
  }
  const end = splitPlotTrace(trace, 1);
  assert.deepEqual(end.drawn, trace.segments);
  assert.equal(end.ahead.length, 0);
});

test("implicit curves are joined into continuous lines", () => {
  const circle = createPlotTrace(plot("implicit", ["x^2 + y^2 - 9"]));
  assert.equal(circle.segments.length, 1);
  const [path] = circle.segments;
  assert.ok(
    Math.hypot(path[0].x - path.at(-1).x, path[0].y - path.at(-1).y) < 1,
  );
  const hyperbola = createPlotTrace(plot("implicit", ["x*y - 1"]));
  assert.equal(hyperbola.segments.length, 2);
});
