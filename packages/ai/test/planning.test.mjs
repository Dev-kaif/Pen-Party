import test from "node:test";
import assert from "node:assert/strict";
import { generateVector, readPlan } from "@repo/ai";

const style = { strokeColor: "#ffffff", strokeWidth: 3 };
const text = (content, x, y) => ({
  type: "text",
  x,
  y,
  content,
  fontSize: 24,
  ...style,
});
const context = (...elements) =>
  JSON.stringify(elements.map((element) => ({ element })));
const plan = (change) => JSON.stringify({ goal: "Complete", ...change });

/** Answers each kind of question, and remembers what was asked. */
const fakeAI = (plans, drawing = "") => {
  const asked = [];
  const ask = async ({ messages, size }) => {
    if (size === "word") return "illustration";
    asked.push({ size, messages: [...messages] });
    return size === "answer" ? plans.shift() : drawing;
  };
  return { ask, asked };
};

test("a plan can be read from around other text, or is refused", () => {
  const { redraw, invented, placement, instructions } = readPlan(
    `Sure!\n${plan({ texts: [{ text: "Tue: swim", replaces: "s2" }], invented: ["swim"] })}`,
  );
  assert.equal(redraw, false);
  assert.deepEqual(invented, ["swim"]);
  assert.equal(placement.texts[0].replaces, "s2");
  assert.match(instructions, /"Tue: swim"/);
  assert.equal(readPlan("no idea"), null);
  assert.equal(readPlan("{}"), null);
});

test("texts are changed without drawing, and what was made up is named", async () => {
  const { ask, asked } = fakeAI([
    plan({
      mayInvent: true,
      texts: [{ text: "Tue: swim", replaces: "s1" }],
      invented: ["swim"],
    }),
  ]);
  const result = await generateVector(ask, {
    prompt: "irgendwas für Dienstag",
    context: context(text("Tue:", 0, 0)),
  });
  assert.equal(result.summary, "Added swim");
  assert.equal(result.shapes[0].element.content, "Tue: swim");
  assert.equal(asked.length, 1);
});

test("a symbol that only a sentence speaks of is asked for once", async () => {
  const box = { type: "rectangle", x: 0, y: 0, width: 200, height: 100 };
  const question = text("With which speed V does the box move?", 0, 200);
  const first = { mayInvent: true, texts: [{ text: "5 kg", beside: "s1" }] };
  const { ask, asked } = fakeAI([
    plan(first),
    plan({ ...first, arrows: [{ from: "s1", way: "right", label: "V" }] }),
  ]);
  const { shapes } = await generateVector(ask, {
    prompt: "complete it",
    context: context({ ...box, ...style }, question),
  });
  assert.equal(asked.length, 2);
  assert.match(asked[1].messages.at(-1).content, /V would only be spoken of/);
  const arrow = shapes.find(({ element }) => element?.type === "arrow").element;
  assert.ok(arrow.x2 > arrow.x1 && arrow.y1 === arrow.y2);

  // It stays as it is when the AI sees no reason to draw it.
  const stubborn = fakeAI([plan(first), plan(first)]);
  const result = await generateVector(stubborn.ask, {
    prompt: "complete it",
    context: context({ ...box, ...style }, question),
  });
  assert.equal(stubborn.asked.length, 2);
  assert.equal(result.shapes.length, 3);
});

test("only what the lists cannot do is drawn by the AI", async () => {
  const { ask, asked } = fakeAI(
    [plan({ draw: "a sun", texts: [{ text: "Hot", beside: "s1" }] })],
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><title>Sun</title><circle cx="900" cy="100" r="40" fill="none" stroke="#ffffff"/></svg>`,
  );
  const { shapes } = await generateVector(ask, {
    prompt: "summer",
    context: context({
      type: "rectangle",
      x: 0,
      y: 0,
      width: 200,
      height: 100,
      ...style,
    }),
  });
  assert.match(asked.at(-1).messages.at(-1).content, /Only draw this: a sun/);
  assert.equal(shapes.length, 3);
  assert.equal(shapes.at(-1).element.content, "Hot");
});
