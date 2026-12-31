import test from "node:test";
import assert from "node:assert/strict";
import {
  boundsOf,
  describeParts,
  intersects,
  placeAdditions,
} from "@repo/canvas-engine";

const style = { strokeColor: "#ffffff", strokeWidth: 3 };
const triangle = {
  id: "t",
  type: "triangle",
  x1: 0,
  y1: 0,
  x2: 0,
  y2: 300,
  x3: 400,
  y3: 300,
  ...style,
};
const box = {
  id: "b",
  type: "rectangle",
  x: 600,
  y: 100,
  width: 100,
  height: 60,
  ...style,
};
const line = (id, y, content) => ({
  id,
  type: "text",
  x: 0,
  y,
  content,
  fontSize: 24,
  strokeColor: "#ffffff",
});
const place = (elements, plan) =>
  placeAdditions(elements, {
    remove: [],
    texts: [],
    arrows: [],
    angles: [],
    ...plan,
  });
const added = (shapes) =>
  shapes.flatMap((shape) =>
    "element" in shape && shape.instead === undefined ? [shape.element] : [],
  );

test("parts are described with their corners, angles and sides", () => {
  const text = describeParts([triangle, line("a", 400, "Hi")]);
  assert.match(text, /s1\.a\(\d+,\d+\) 53°/);
  assert.match(text, /s1\.b\(\d+,\d+\) 90°/);
  assert.match(text, /s1\.c\(\d+,\d+\) 37°/);
  assert.match(text, /a-b upright, b-c level, c-a sloping, a is higher/);
  assert.match(text, /s2 text "Hi"/);
});

test("arrows go along a side, away from it, or to another part", () => {
  const [along, off, to] = added(
    place([triangle, box], {
      arrows: [
        { id: "a1", from: "s2", way: "s1.c>s1.a" },
        { id: "a2", from: "s2", way: "off s1.a-s1.c" },
        { id: "a3", from: "s1", to: "s2" },
      ],
    }),
  );
  const slope = ({ x1, y1, x2, y2 }) => (y2 - y1) / (x2 - x1);
  assert.ok(along.x2 < along.x1 && Math.abs(slope(along) - 0.75) < 0.001);
  assert.ok(off.y2 < off.y1 && Math.abs(slope(off) + 4 / 3) < 0.001);
  assert.ok(to.x1 > 400 - 1 && to.x2 < 600);
});

test("an angle mark is at its corner, with its label clear of the sides", () => {
  const shapes = added(
    place([triangle], { angles: [{ at: "s1.c", label: "37°" }] }),
  );
  const mark = boundsOf(shapes.find(({ type }) => type === "vectorPath"));
  assert.ok(mark.minX > 300 && mark.maxY < 305);
  const label = shapes.filter(({ content }) => content === "37°");
  assert.equal(label.length, 1);
  // Repeating the label as a text does not write it twice.
  const again = place([triangle], {
    angles: [{ at: "s1.c", label: "37°" }],
    texts: [{ text: "37°", beside: "s1.c" }],
  });
  assert.equal(
    added(again).filter(({ content }) => content === "37°").length,
    1,
  );
});

test("the lines below a text that got longer make room for it", () => {
  const list = [
    line("a", 0, "One"),
    line("b", 40, "Two"),
    line("c", 80, "End"),
  ];
  const shapes = place(list, {
    texts: [{ text: "Two and many more words ".repeat(4), replaces: "s2" }],
  });
  const [, two, end] = shapes.map((shape) =>
    "keep" in shape ? list[shape.keep] : shape.element,
  );
  assert.match(two.content, /\n/);
  assert.equal(two.x, 0);
  assert.ok(!intersects(boundsOf(two), boundsOf(end)));
});

test("everything wrong is named, and nothing else is removed", () => {
  assert.throws(
    () =>
      place([triangle, box], {
        arrows: [{ id: "a1", from: "s9", way: "up" }],
        angles: [{ at: "s1.g" }],
      }),
    /"s9".*"s1\.g"/s,
  );
  assert.deepEqual(place([triangle, box], { remove: ["s1", "s7"] }), [
    { keep: 1 },
  ]);
});

test("labels in a crowded drawing stand outside, with arrows to the parts", () => {
  const disc = (id, radius, fillColor) => ({
    id,
    type: "circle",
    x: 0,
    y: 0,
    radiusX: radius,
    radiusY: radius,
    fillColor,
    ...style,
  });
  const rings = [
    disc("a", 300, "#aa0000"),
    disc("b", 200, "#00aa00"),
    disc("c", 80, "#0000aa"),
  ];
  const items = added(
    place(rings, {
      texts: [
        { text: "Crust", beside: "s1 left" },
        { text: "Mantle", beside: "s2 right" },
        { text: "Core", beside: "s3" },
        { text: "Deep mantle", beside: "s2 bottom" },
      ],
    }),
  );
  const texts = items.filter(({ type }) => type === "text");
  const arrows = items.filter(({ type }) => type === "arrow");
  assert.equal(texts.length, 4);
  assert.equal(arrows.length, 4);
  for (const text of texts) {
    const { minX, maxX } = boundsOf(text);
    assert.ok(maxX < -300 || minX > 300, text.content);
    assert.ok(
      texts.every(
        (other) =>
          other === text || !intersects(boundsOf(other), boundsOf(text)),
      ),
    );
  }
  // Each arrow ends where its part can be seen.
  const distances = arrows
    .map(({ x2, y2 }) => Math.hypot(x2, y2))
    .sort((a, b) => a - b);
  assert.ok(distances[0] < 80);
  assert.ok(distances[1] > 80 && distances[2] < 201 && distances[3] > 200);
});

test("a few labels with room beside their parts need no arrows", () => {
  const boxes = [0, 400, 800].map((x, at) => ({ ...box, id: `b${at}`, x }));
  const items = added(
    place(boxes, {
      texts: boxes.map((_, at) => ({
        text: `Box ${at}`,
        beside: `s${at + 1}`,
      })),
    }),
  );
  assert.ok(items.every(({ type }) => type === "text"));
});

test("a text can be written into an empty box", () => {
  const [text] = added(
    place([box], { texts: [{ text: "Boss", beside: "s1 inside" }] }),
  );
  const { minX, minY, maxX, maxY } = boundsOf(text);
  assert.ok(minX > 600 && maxX < 700 && minY > 100 && maxY < 160);
});
