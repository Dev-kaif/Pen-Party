import test from "node:test";
import assert from "node:assert/strict";
import {
  Scene,
  attachArrow,
  bendLine,
  cutElement,
  exportSvg,
  geometryBoundsOf,
  hitTest,
  middleOf,
  resizeElement,
  rotateElement,
  selectionFrame,
  translateElement,
  withConnections,
} from "../dist/index.js";

const line = (extra = {}) => ({
  id: "l",
  type: "line",
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 0,
  strokeWidth: 2,
  ...extra,
});
const rect = (id, x, y) => ({
  id,
  type: "rectangle",
  x,
  y,
  width: 100,
  height: 60,
  strokeWidth: 2,
});
const close = (a, b, reach = 0.01) =>
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) <= reach, JSON.stringify([a, b]));

test("a bent line passes the point and straightens near its chord", () => {
  const scene = new Scene();
  const bent = bendLine(line(), { x: 60, y: 40 }, scene, 5);
  close(middleOf(bent), { x: 60, y: 40 });
  assert.ok(geometryBoundsOf(bent).maxY >= 39.9);
  assert.ok(hitTest(bent, 60, 40, 2));
  assert.ok(!hitTest(bent, 50, 0, 6));
  assert.equal(bendLine(bent, { x: 50, y: 3 }, scene, 5).bend, undefined);
});

test("the bend survives moving, resizing and rotating", () => {
  const scene = new Scene();
  const bent = bendLine(line(), { x: 50, y: 40 }, scene, 5);
  close(middleOf(translateElement(bent, 10, 20)), { x: 60, y: 60 });
  const box = geometryBoundsOf(bent);
  const wide = resizeElement(bent, box, { ...box, maxX: 300 });
  close(middleOf(wide), { x: 150, y: 40 });
  const turned = rotateElement(bent, { x: 0, y: 0 }, Math.PI / 2);
  const frame = selectionFrame([turned]);
  close(frame.middle, { x: -40, y: 50 });
  close(frame.endpoints[1], { x: 0, y: 100 });
  // Bending a rotated line keeps its ends where they are.
  const again = selectionFrame([bendLine(turned, { x: 70, y: 50 }, scene, 5)]);
  close(again.middle, { x: 70, y: 50 });
  close(again.endpoints[1], { x: 0, y: 100 });
});

test("attached arrows stay on their shapes when bent and moved", () => {
  const scene = new Scene();
  scene.set(rect("a", 0, 0));
  scene.set(rect("b", 400, 0));
  const straight = attachArrow(
    { ...line({ x1: 50, y1: 30, x2: 450, y2: 30 }), type: "arrow" },
    scene,
    { tolerance: 10 },
  );
  for (const point of [
    { x: 250, y: 200 },
    { x: 250, y: -300 },
    { x: 120, y: 90 },
    { x: 600, y: 300 },
  ]) {
    const bent = bendLine(straight, point, scene, 5);
    close(middleOf(bent), point);
    assert.ok(bent.startBinding && bent.endBinding);
    scene.set(bent);
    // Working it out again from what is saved gives the same arrow.
    const same = withConnections(scene, new Map([["l", bent]])).get("l");
    close({ x: same.x1, y: same.y1 }, { x: bent.x1, y: bent.y1 }, 0.5);
    close({ x: same.x2, y: same.y2 }, { x: bent.x2, y: bent.y2 }, 0.5);
    const moved = withConnections(
      scene,
      new Map([["b", { ...rect("b", 420, 250) }]]),
    ).get("l");
    assert.ok(moved.bend);
    const gap = (p, r) =>
      Math.hypot(
        Math.max(r.x - p.x, 0, p.x - r.x - 100),
        Math.max(r.y - p.y, 0, p.y - r.y - 60),
      );
    assert.ok(
      Math.abs(gap({ x: moved.x2, y: moved.y2 }, { x: 420, y: 250 }) - 6) < 1,
      JSON.stringify(moved),
    );
  }
});

test("cutting and exporting keep the curve", () => {
  const bent = bendLine(line(), { x: 50, y: 40 }, new Scene(), 5);
  const pieces = cutElement(bent, [{ x: 50, y: 40 }], 5);
  assert.equal(pieces.length, 2);
  for (const piece of pieces) {
    assert.ok(piece.bend);
    const { x, y } = middleOf(piece);
    assert.ok(Math.abs(y - (160 * x * (100 - x)) / 10000) < 0.5);
  }
  assert.match(exportSvg([bent]), /M0 0Q50 80 100 0/);
});
