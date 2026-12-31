import test from "node:test";
import assert from "node:assert/strict";
import { chooseTask } from "@repo/ai";

const context = (...types) =>
  JSON.stringify(types.map((type) => ({ element: { type, content: "Hi" } })));

test("improving a picture never turns it into a diagram", async () => {
  const ask = async () => "diagram";
  const paths = context("vectorPath", "vectorPath", "circle");
  assert.equal(await chooseTask(ask, "add labels", paths), "svg");
  const boxes = context("rectangle", "text", "circle", "text", "arrow");
  assert.equal(await chooseTask(ask, "tidy up", boxes), "diagram");
  assert.equal(
    await chooseTask(ask, "make it a flowchart", paths),
    "diagram",
    "unless that is what was asked for",
  );
  assert.equal(await chooseTask(ask, "x", context("mathematical")), "math");
});
