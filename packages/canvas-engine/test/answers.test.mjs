import assert from "node:assert/strict";
import test from "node:test";
import { boundsOf, placeAnswers, placeText, Scene } from "../dist/index.js";

const text = (id, x, y, content, extra) => ({
  id,
  type: "text",
  x,
  y,
  content,
  fontSize: 40,
  strokeColor: "#ffffff",
  ...extra,
});
const stroke = (id, x, y, width, height) => ({
  id,
  type: "freehand",
  points: [
    { x, y },
    { x: x + width, y: y + height },
  ],
  size: 1,
});
const box = (id, x, y, width, height) => ({
  id,
  type: "rectangle",
  x,
  y,
  width,
  height,
});
function place(elements, answers, seen = true) {
  const scene = new Scene();
  for (const element of elements) scene.set(element);
  const picture = seen && {
    area: scene.contentBounds(),
    parts: elements.map((e) => ({ id: e.id, bounds: boundsOf(e) })),
  };
  const made = placeAnswers(
    answers.map((answer) => ({ number: "", box: null, ...answer })),
    picture || null,
    scene,
    { x: 0, y: 0 },
  );
  const covers = made.some((one) =>
    elements.some((e) => {
      const [a, b] = [boundsOf(one), boundsOf(e)];
      return (
        a.minX < b.maxX - 0.01 &&
        a.maxX > b.minX + 0.01 &&
        a.minY < b.maxY - 0.01 &&
        a.maxY > b.minY + 0.01
      );
    }),
  );
  return { made, texts: made.filter((e) => e.type === "text"), covers };
}
const sum = { problem: "3 × 240 + 90", label: "= 810" };

test("an answer follows typed text on its baseline, in its size", () => {
  const { made, texts, covers } = place(
    [text("a", 100, 200, "3*240+90", { fontFamily: "serif" })],
    [sum],
  );
  assert.equal(made.length, 2);
  assert.deepEqual(
    [texts[0].content, texts[0].y, texts[0].fontSize, texts[0].fontFamily],
    ["= 810", 200, 40, "serif"],
  );
  assert.ok(!covers);
  assert.ok(texts[0].x < 100 + 8 * 20 + 40);
});

test("there is no second equals sign", () => {
  const { texts } = place([text("a", 0, 0, "3 × 240 + 90 =")], [sum]);
  assert.equal(texts[0].content, "810");
});

test("without room it goes below, past anything in the way", () => {
  const problem = text("a", 0, 0, "3 × 240 + 90");
  const right = box("b", 250, -60, 300, 120);
  const below = place([problem, right], [sum]);
  assert.ok(!below.covers);
  assert.ok(below.texts[0].y > 40 && below.texts[0].y < 80);
  const further = place([problem, right, box("c", 0, 20, 200, 90)], [sum]);
  assert.ok(!further.covers);
  assert.ok(further.texts[0].y > 110);
});

test("a frame around the problem is not in the way, unless it is crossed", () => {
  const problem = text("a", 0, 0, "3 × 240 + 90");
  assert.equal(
    place([problem, box("f", -50, -80, 900, 200)], [sum]).texts[0].y,
    0,
  );
  assert.notEqual(
    place([problem, box("f", -50, -80, 320, 200)], [sum]).texts[0].y,
    0,
  );
});

test("lines of one text each get their own answer", () => {
  const { texts } = place(
    [text("a", 0, 0, "2 + 2\n3 × 4 + 5 + 6 + 7")],
    [
      { problem: "2 + 2", label: "= 4", number: "(1)" },
      { problem: "3 × 4 + 5 + 6 + 7", label: "= 30", number: "(2)" },
    ],
  );
  assert.deepEqual(
    texts.map(({ content, y }) => [content, y]),
    [
      ["(1) = 4", 0],
      ["(2) = 30", 48],
    ],
  );
});

test("handwriting is found by its place in the picture", () => {
  // Two lines of digits, 50 high, with a small minus sign.
  const first = [stroke("a", 0, 0, 30, 50), stroke("b", 50, 25, 30, 1)];
  first.push(stroke("c", 100, 0, 30, 50));
  const second = [stroke("d", 0, 200, 30, 50), stroke("e", 60, 200, 30, 50)];
  const { texts, covers } = place(
    [...first, ...second],
    [
      {
        problem: "7 − 1",
        label: "= 6",
        box: { left: 0, top: 0, right: 1, bottom: 0.22 },
      },
      {
        problem: "11",
        label: "= 11",
        box: { left: 0, top: 0.8, right: 0.7, bottom: 1 },
      },
    ],
  );
  assert.ok(!covers);
  assert.ok(Math.abs(texts[0].y - 50) < 2 && texts[0].x > 130);
  assert.ok(Math.abs(texts[1].y - 250) < 2 && texts[1].x < 130);
  assert.ok(texts[0].fontSize > 60 && texts[0].fontSize < 80);
});

test("a typed question lands in free space", () => {
  assert.equal(place([], [sum], false).texts[0].y, 0);
  assert.ok(!place([box("b", -200, -200, 400, 400)], [sum], false).covers);
});

test("steps go below the answer and cover nothing", () => {
  const scene = new Scene();
  scene.set(box("a", 0, 0, 100, 40));
  scene.set(box("b", 0, 60, 100, 40));
  const steps = placeText(
    "1. One\n2. Two",
    18,
    boundsOf(scene.get("a")),
    scene,
    {
      x: 0,
      y: 0,
    },
  );
  assert.ok(boundsOf(steps).minY >= 100);
});
