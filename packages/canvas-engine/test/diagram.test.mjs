import test from "node:test";
import assert from "node:assert/strict";
import { boundsOf, layoutDiagram } from "../dist/index.js";

const nodes = (...labels) =>
  labels.map((label, i) => ({ id: String.fromCharCode(97 + i), label }));
const edges = (text) =>
  text.split(" ").map((pair) => ({ from: pair[0], to: pair[1] }));
const boxesOf = (elements) =>
  elements
    .filter((e) => ["rectangle", "circle", "polygon"].includes(e.type))
    .map(boundsOf);
const overlaps = (a, b) =>
  a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
function assertClean(elements) {
  const loose = elements
    .filter((e) => e.type === "text" && !e.groupId)
    .map(boundsOf);
  const all = [...boxesOf(elements), ...loose];
  all.forEach((a, i) =>
    all
      .slice(i + 1)
      .forEach((b) =>
        assert.ok(!overlaps(a, b), JSON.stringify([a, b], null, 1)),
      ),
  );
  for (const element of elements)
    for (const value of Object.values(boundsOf(element)))
      assert.ok(Number.isFinite(value));
}
/** Points along every line, to check that no line runs through a box. */
function samples({ commands }) {
  const points = [];
  let at = { x: 0, y: 0 };
  // The last three commands are the arrow tip.
  for (const c of commands.slice(0, -3)) {
    if (c.command !== "M")
      for (let t = 0; t <= 1; t += 0.05) {
        const s = 1 - t;
        const mix = (k) =>
          c.command === "L"
            ? s * at[k] + t * c[k]
            : s ** 3 * at[k] +
              3 * s * s * t * c[`${k}1`] +
              3 * s * t * t * c[`${k}2`] +
              t ** 3 * c[k];
        points.push({ x: mix("x"), y: mix("y") });
      }
    at = c;
  }
  return points;
}
function assertLinesClear(elements) {
  const boxes = boxesOf(elements);
  for (const line of elements.filter((e) => e.type === "vectorPath"))
    for (const { x, y } of samples(line))
      for (const b of boxes)
        assert.ok(
          !(
            x > b.minX + 3 &&
            x < b.maxX - 3 &&
            y > b.minY + 3 &&
            y < b.maxY - 3
          ),
          `line passes through a box at ${x},${y}`,
        );
}

const login = {
  title: "Login",
  nodes: [
    { id: "a", label: "Open login page", shape: "ellipse" },
    { id: "b", label: "Enter email and password" },
    { id: "c", label: "Correct?", shape: "box" },
    { id: "d", label: "Show the dashboard with everything on it" },
    { id: "e", label: "Show an error" },
  ],
  edges: [
    { from: "a", to: "b" },
    { from: "b", to: "c" },
    { from: "c", to: "d", label: "Yes" },
    { from: "c", to: "e", label: "No" },
    { from: "e", to: "b", label: "Try again" },
  ],
};

test("a flow with labels and a loop back has no overlaps either way", () => {
  for (const direction of ["down", "right"]) {
    const elements = layoutDiagram({ ...login, direction });
    assert.equal(boxesOf(elements).length, 5);
    assert.equal(elements.filter((e) => e.type === "vectorPath").length, 5);
    assertClean(elements);
    assertLinesClear(elements);
    assert.equal(new Set(elements.map((e) => e.id)).size, elements.length);
  }
});

test("lines that skip rows go around the boxes in between", () => {
  const elements = layoutDiagram({
    nodes: nodes("A", "B", "C", "D", "E", "F"),
    edges: edges("ab bc cd ad ac be ef af fa"),
  });
  assertClean(elements);
  assertLinesClear(elements);
});

test("large random plans stay clean", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 25; round++) {
    const count = 3 + Math.floor(random() * 22);
    const list = Array.from({ length: count }, (_, i) => ({
      id: `n${i}`,
      label: "word ".repeat(1 + Math.floor(random() * 9)),
    }));
    const links = Array.from({ length: Math.floor(count * 1.4) }, () => ({
      from: `n${Math.floor(random() * count)}`,
      to: `n${Math.floor(random() * count)}`,
      ...(random() < 0.3 ? { label: "a label" } : {}),
    }));
    const elements = layoutDiagram({
      nodes: list,
      edges: links,
      direction: round % 2 ? "right" : "down",
    });
    assertClean(elements);
    assertLinesClear(elements);
  }
});

test("mind maps grow to both sides and cycles close their ring", () => {
  const map = layoutDiagram({
    layout: "mindmap",
    nodes: nodes("Root", "One", "Two", "Three", "Four", "Five"),
    edges: edges("ab ac ad ae bf"),
  });
  assertClean(map);
  const [root, ...rest] = boxesOf(map);
  assert.ok(rest.some((b) => b.maxX < root.minX));
  assert.ok(rest.some((b) => b.minX > root.maxX));

  const cycle = layoutDiagram({
    layout: "cycle",
    title: "Water cycle",
    nodes: nodes("Evaporation", "Condensation", "Rain", "Collection"),
    edges: edges("ab bc cd da").map((edge) => ({ ...edge, label: "then" })),
  });
  assertClean(cycle);
  assertLinesClear(cycle);
});

test("a mind map or cycle that does not fit its form becomes a flow", () => {
  for (const layout of ["mindmap", "cycle"]) {
    const elements = layoutDiagram({
      layout,
      nodes: nodes("A", "B", "C"),
      edges: edges("ac bc ab"),
    });
    assert.equal(elements.filter((e) => e.type === "vectorPath").length, 3);
    assertClean(elements);
  }
  assert.deepEqual(layoutDiagram({ nodes: [], edges: [] }), []);
  assert.equal(
    layoutDiagram({ nodes: nodes("Alone"), edges: edges("aa") }).length,
    3,
  );
});
