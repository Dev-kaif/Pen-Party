import test from "node:test";
import assert from "node:assert/strict";
import { plotFrame } from "../dist/index.js";

test("the frame of a plot goes around its curve", () => {
  const plot = (mode, expressions, domain) => ({
    id: "m",
    type: "mathematical",
    x: 40,
    y: -20,
    definition: {
      schemaVersion: 1,
      mode,
      expressions,
      variables: {},
      domain,
      settings: { scale: 10, samples: 400 },
    },
  });
  const heart = plotFrame(
    plot(
      "parametric",
      ["16*sin(t)^3", "13*cos(t)-5*cos(2*t)-2*cos(3*t)-cos(4*t)"],
      [0, 2 * Math.PI],
    ),
  );
  assert.deepEqual(heart, { halfWidth: 16, halfHeight: 18, step: 2 });
  assert.deepEqual(plotFrame(plot("cartesian", ["sin(x)"], [-10, 10])), {
    halfWidth: 10,
    halfHeight: 10,
    step: 1,
  });
  const steep = plotFrame(plot("cartesian", ["x^3"], [-10, 10]));
  assert.ok(steep.halfWidth === 10 && steep.halfHeight <= 40, steep);
});
