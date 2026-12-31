import test from "node:test";
import assert from "node:assert/strict";
import { chooseTask, wantsRedraw } from "@repo/ai";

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

test("rough sketches are drawn again when asked to look better", () => {
  const sketch = ["freehand", "freehand", "line", "text", "text"];
  const picture = ["vectorPath", "vectorPath", "text"];
  for (const request of [
    "draw the daigram properly",
    "write question properly",
    "clean this up",
    "Improve the selected content while preserving its meaning.",
  ])
    assert.ok(wantsRedraw(request, sketch), request);
  for (const request of ["add labels properly", "make the car red", "remove F"])
    assert.ok(!wantsRedraw(request, sketch), request);
  assert.ok(!wantsRedraw("make the colors nicer", picture));
  assert.ok(wantsRedraw("redraw it with more detail", picture));
});
