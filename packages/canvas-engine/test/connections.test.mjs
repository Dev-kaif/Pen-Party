import test from "node:test";
import assert from "node:assert/strict";
import {
  Scene,
  attachArrow,
  attachedTo,
  boundsOf,
  distanceToSegment,
  layoutDiagram,
  resizeElement,
  rotateElement,
  translateElement,
  withConnections,
  withNewIds,
  worldOutline,
} from "../dist/index.js";

const rect = (id, x, y, width = 100, height = 60, extra = {}) => ({
  id,
  type: "rectangle",
  x,
  y,
  width,
  height,
  strokeWidth: 2,
  ...extra,
});
const arrow = (x1, y1, x2, y2) => ({
  id: "arrow",
  type: "arrow",
  x1,
  y1,
  x2,
  y2,
  strokeWidth: 2,
});
const sceneOf = (...elements) => {
  const scene = new Scene();
  elements.forEach((element) => scene.set(element));
  return scene;
};
const connect = (scene, line, options = {}) => {
  const attached = attachArrow(line, scene, { tolerance: 14, ...options });
  scene.set(attached);
  return attached;
};
const change = (scene, ...elements) => {
  const result = withConnections(
    scene,
    new Map(elements.map((element) => [element.id, element])),
  );
  for (const element of result.values()) if (element) scene.set(element);
  return result;
};
const distanceTo = (shape, point) =>
  Math.min(
    ...worldOutline(shape).flatMap((path) =>
      path.slice(1).map((to, i) => distanceToSegment(point, path[i], to)),
    ),
  );
const near = (actual, expected, room = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= room, `${actual} ≠ ${expected}`);
/** Both ends sit just outside of their shapes. */
function assertTouches(scene) {
  const line = scene.get("arrow");
  const [from, to] = attachedTo(line).map((id) => scene.get(id));
  for (const [shape, point] of [
    [from, { x: line.x1, y: line.y1 }],
    [to, { x: line.x2, y: line.y2 }],
  ]) {
    const distance = distanceTo(shape, point);
    assert.ok(distance > 2 && distance <= 6.01, `${shape.id}: ${distance}`);
  }
}

test("an arrow between shapes stops at their edges and follows them", () => {
  const scene = sceneOf(rect("a", 0, 0), rect("b", 300, 0));
  const line = connect(scene, arrow(50, 30, 350, 30));
  assert.deepEqual(attachedTo(line), ["a", "b"]);
  [line.x1, line.y1, line.x2, line.y2].forEach((value, i) =>
    near(value, [106, 30, 294, 30][i]),
  );
  // Around the first shape, larger, turned, and back again.
  for (const next of [
    translateElement(scene.get("b"), -300, 250),
    translateElement(scene.get("b"), -650, -400),
    rotateElement(scene.get("b"), { x: 350, y: 30 }, 0.7),
    resizeElement(scene.get("b"), boundsOf(scene.get("b")), {
      minX: 500,
      minY: 200,
      maxX: 900,
      maxY: 420,
    }),
  ]) {
    assert.ok(change(scene, next).has("arrow"));
    assertTouches(scene);
  }
});

test("tips follow the real outline of round, slanted and turned shapes", () => {
  for (const shape of [
    { id: "b", type: "circle", x: 400, y: 30, radiusX: 70, radiusY: 40 },
    {
      id: "b",
      type: "triangle",
      x1: 400,
      y1: 0,
      x2: 460,
      y2: 90,
      x3: 340,
      y3: 90,
    },
    {
      id: "b",
      type: "polygon",
      x: 0,
      y: 0,
      points: [
        { x: 400, y: 0 },
        { x: 450, y: 40 },
        { x: 400, y: 80 },
        { x: 350, y: 40 },
      ],
    },
    rect("b", 350, 0, 100, 60, { rotation: 0.6 }),
  ]) {
    const scene = sceneOf(rect("a", 0, 0), shape);
    connect(scene, arrow(50, 30, 400, 45));
    for (const [dx, dy] of [
      [0, 200],
      [-400, 0],
      [90, -500],
    ]) {
      change(scene, translateElement(scene.get("b"), dx, dy));
      assertTouches(scene);
    }
  }
});

test("moving everything together changes nothing else", () => {
  const scene = sceneOf(rect("a", 0, 0), rect("b", 300, 90));
  connect(scene, arrow(30, 20, 330, 130));
  const before = scene.get("arrow");
  change(scene, ...scene.all().map((e) => translateElement(e, 40, -25)));
  const after = scene.get("arrow");
  for (const key of ["x1", "x2"]) near(after[key], before[key] + 40);
  for (const key of ["y1", "y2"]) near(after[key], before[key] - 25);
  // Settled: saving it again does not produce another change.
  assert.equal(change(scene, scene.get("a")).size, 1);
});

test("what an arrow attaches to", () => {
  const label = {
    id: "label",
    type: "text",
    x: 330,
    y: 35,
    content: "Box",
    fontSize: 18,
  };
  const scene = sceneOf(
    rect("a", 0, 0),
    rect("b", 300, 0),
    rect("frame", -100, -200, 800, 600),
    label,
  );
  const targets = (line, options) =>
    attachedTo(attachArrow(line, scene, { tolerance: 14, ...options }));
  // The label stands for its box, and the frame around both is left alone.
  assert.deepEqual(targets(arrow(50, 30, 345, 30)), ["a", "b"]);
  assert.deepEqual(targets(arrow(50, 30, 200, 200)), ["a"]);
  assert.deepEqual(targets(arrow(10, 10, 60, 40)), []);
  assert.deepEqual(targets(arrow(50, 30, 345, 30), { disabled: true }), []);
});

test("deleting a shape lets go of its arrow", () => {
  const scene = sceneOf(rect("a", 0, 0), rect("b", 300, 0));
  const line = connect(scene, arrow(50, 30, 350, 30));
  const next = withConnections(scene, new Map([["b", null]])).get("arrow");
  assert.deepEqual(attachedTo(next), ["a"]);
  assert.equal(next.x2, line.x2);
});

test("copies stay attached to each other only", () => {
  const scene = sceneOf(rect("a", 0, 0), rect("b", 300, 0));
  connect(scene, arrow(50, 30, 350, 30));
  const copies = withNewIds(scene.all());
  const ids = copies.map(({ id }) => id);
  assert.deepEqual(attachedTo(copies[2]), ids.slice(0, 2));
  assert.deepEqual(attachedTo(withNewIds([scene.get("arrow")])[0]), []);
});

test("diagram connectors bend with their boxes and carry their labels", () => {
  for (const layout of ["flow", "mindmap", "cycle"]) {
    const scene = sceneOf(
      ...layoutDiagram({
        layout,
        nodes: ["a", "b", "c"].map((id) => ({ id, label: id })),
        edges:
          layout === "mindmap"
            ? [
                { from: "a", to: "b" },
                { from: "a", to: "c" },
              ]
            : [
                { from: "a", to: "b", label: "Yes" },
                { from: "b", to: "c" },
                { from: "c", to: "a" },
              ],
      }),
    );
    const lines = scene.all().filter((e) => e.type === "vectorPath");
    const [line] = lines;
    const [from, to] = attachedTo(line);
    assert.ok(scene.get(from) && scene.get(to));
    const tipOf = (path) => {
      const { commands } = path;
      const c = commands.at(layout === "mindmap" ? -1 : -2);
      return { x: path.x + c.x, y: path.y + c.y };
    };
    const old = tipOf(line);
    const text = scene.all().find((e) => e.connectorId === line.id);
    const moved = change(scene, translateElement(scene.get(to), 200, 80));
    const tip = tipOf(scene.get(line.id));
    near(tip.x, old.x + 200);
    near(tip.y, old.y + 80);
    const first = scene.get(line.id).commands[0];
    near(first.x, line.commands[0].x);
    if (text) {
      const shift = moved.get(text.id).x - text.x;
      assert.ok(shift > 20 && shift < 180, `label moved ${shift}`);
    } else assert.equal(layout, "mindmap");
    // Moved back, the line has its old shape again.
    change(scene, translateElement(scene.get(to), -200, -80));
    near(tipOf(scene.get(line.id)).x, old.x);
    // All of it together moves as one.
    const all = scene.all();
    const result = change(scene, ...all.map((e) => translateElement(e, 9, 9)));
    assert.equal(result.size, all.length);
    assert.equal(
      result.get(line.id).commands.length,
      scene.get(line.id).commands.length,
    );
  }
});
