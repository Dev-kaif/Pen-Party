import test from "node:test";
import assert from "node:assert/strict";
import {
  applyEdit,
  boundsOf,
  describeForEdit,
  outlineSketch,
  editProblem,
  readEdit,
  translateElement,
} from "../dist/index.js";

const box = (id, x, y, more) => ({
  id,
  type: "rectangle",
  x,
  y,
  width: 100,
  height: 60,
  strokeColor: "#ff0000",
  strokeWidth: 2,
  groupId: "g",
  ...more,
});
// Far from 0,0, where drawings mostly are.
const drawing = [box("a", -900, 2000), box("b", -700, 2100)];
const svg = (content, attributes = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"${attributes}>${content}</svg>`;
const apply = (answer, current = drawing) =>
  applyEdit(readEdit(answer, drawing).shapes, drawing, current);
const near = (a, b, by = 2) => assert.ok(Math.abs(a - b) <= by, `${a} ~ ${b}`);

test("labels land beside the drawing, which stays exactly as it was", () => {
  const { area, fontSize } = describeForEdit(drawing);
  const result = apply(
    svg(
      `<text x="${area.left}" y="${area.bottom}" font-size="${fontSize}" fill="#ffffff">Top</text>`,
    ),
  );
  assert.equal(result.length, 3);
  assert.equal(result[0], drawing[0]);
  assert.equal(result[1], drawing[1]);
  near(result[2].x, -900);
  near(result[2].y, 2160);
  near(result[2].fontSize, 14, 0.5);
  assert.equal(result[2].groupId, "g");
});

test("a shape can be replaced in its place, or removed", () => {
  const { svg: listing } = describeForEdit(drawing);
  assert.match(listing, /id="s1"[\s\S]*id="s2"/);
  const first = /<path id="s1"[^>]*>/.exec(listing)[0];
  const result = apply(svg(first.replace("#ff0000", "#00ff00")));
  assert.equal(result.length, 2);
  assert.equal(result[0].strokeColor, "#00ff00");
  const [was, is] = [boundsOf(drawing[0]), boundsOf(result[0])];
  for (const side of ["minX", "minY", "maxX", "maxY"])
    near(is[side], was[side]);
  assert.equal(result[1], drawing[1]);
  assert.deepEqual(apply(svg("", ' data-remove="s2"')), [drawing[0]]);
});

test("changes follow a drawing that was moved in the meantime", () => {
  const { area } = describeForEdit(drawing);
  const moved = drawing.map((element) => translateElement(element, 500, -300));
  const answer = svg(`<text x="${area.left}" y="${area.bottom}">Top</text>`);
  const result = apply(answer, moved);
  assert.equal(result[0], moved[0]);
  near(result[2].x, -400);
  near(result[2].y, 1860);
  // Nor does what was deleted come back.
  assert.equal(apply(answer, [drawing[0]]).length, 2);
});

test("an added background goes behind, and useless answers are refused", () => {
  const { width, height } = describeForEdit(drawing);
  const [back] = apply(
    svg(`<rect width="${width}" height="${height}" fill="#0b0d12"/>`),
  );
  assert.equal(back.fillColor, "#0b0d12");
  const wordy = `Here it is:\n\`\`\`svg\n${svg("", ' data-remove="s2"')}\n\`\`\`\nDone.`;
  assert.deepEqual(apply(wordy), [drawing[0]]);
  assert.throws(() => readEdit(svg(""), drawing), /changes nothing/);
  assert.throws(
    () => readEdit(svg("", ' data-remove="all"'), drawing),
    /nothing over/,
  );
});

test("photos and plots stay, and can not be claimed", () => {
  const photo = { id: "p", type: "image", x: 0, y: 0, width: 50, height: 50 };
  const all = [photo, box("a", 60, 0)];
  assert.match(describeForEdit(all).svg, /<image [\s\S]*id="s2"/);
  const { shapes } = readEdit(svg("", ' data-remove="s1 s2"'), all);
  assert.deepEqual(shapes, [{ keep: 0 }]);
});

test("hundreds of shapes fit, but not everything", () => {
  const many = (count) =>
    Array.from({ length: count }, (_, i) => box(`${i}`, i * 7.123456, i));
  assert.equal(editProblem(many(300)), null);
  assert.match(editProblem(many(301)), /up to 300/);
  const points = Array.from({ length: 30_000 }, (_, i) => ({
    x: (i * 37) % 2000,
    y: (i * 91) % 2000,
  }));
  assert.match(
    editProblem([{ id: "f", type: "freehand", points }]),
    /too detailed/,
  );
});

test("a redrawn sketch replaces everything but photos", () => {
  const photo = { id: "p", type: "image", x: 0, y: 0, width: 50, height: 50 };
  const all = [photo, ...drawing];
  const read = (content) => readEdit(svg(content), all, { whole: true }).shapes;
  const shapes = read('<circle id="s2" cx="500" cy="500" r="40"/>');
  assert.equal(shapes.length, 2);
  assert.deepEqual(shapes[0], { keep: 0 });
  assert.equal(shapes[1].instead, undefined);
  assert.throws(() => read(""), /changes nothing/);
});

test("things stand on their line, and arrows are real ones", () => {
  const { width, height } = describeForEdit(drawing);
  const [y1, y2] = [height * 0.3, height * 0.7];
  const read = (line) =>
    readEdit(
      svg(
        `<g data-on="${line} 0.5"><path d="M-10 0 H10" stroke="#ffffff" fill="none"/><path d="M0 0 V-40" stroke="#ffffff" fill="none"/></g><line id="arrow1" x1="10" y1="10" x2="90" y2="10" stroke="#ffffff"/>`,
      ),
      drawing,
      { whole: true },
    ).shapes.map(({ element }) => element);
  for (const line of [`0 ${y1} ${width} ${y2}`, `${width} ${y2} 0 ${y1}`]) {
    const [ground, up, arrow] = read(line);
    const [a, b] = ground.commands;
    near((b.y - a.y) / (b.x - a.x), (y2 - y1) / width, 0.001);
    assert.ok(up.commands[1].y < up.commands[0].y);
    assert.equal(arrow.type, "arrow");
    assert.ok(arrow.x2 > arrow.x1);
  }
});

test("labels go beside their part", () => {
  const read = (part) =>
    readEdit(
      svg(
        `${part}<text id="label-a" x="5" y="5" font-size="10" fill="#ffffff">hi</text>`,
      ),
      drawing,
      { whole: true },
    ).shapes.map(({ element }) => element);
  const [box, label] = read(
    '<rect id="a" x="50" y="60" width="40" height="20" fill="none" stroke="#ffffff"/>',
  ).map(boundsOf);
  near((label.minX + label.maxX) / 2, (box.minX + box.maxX) / 2, 1);
  assert.ok(label.maxY <= box.minY);
  // Not above when something is there already.
  const [part, , beside] = read(
    '<rect id="a" x="50" y="60" width="40" height="20" fill="none" stroke="#ffffff"/><rect x="40" y="10" width="60" height="48" fill="#ff0000"/>',
  ).map(boundsOf);
  assert.ok(beside.minX >= part.maxX || beside.maxX <= part.minX);
});

test("a sketch is outlined without its wobbles", () => {
  const stroke = (id, points) => ({ id, type: "freehand", points });
  const text = outlineSketch([
    stroke("a", [
      { x: 0, y: 0 },
      { x: 50, y: 1 },
      { x: 100, y: 0 },
    ]),
    stroke("b", [
      { x: 101, y: 1 },
      { x: 100, y: 100 },
    ]),
  ]);
  const [a, b] = text.split("\n").map((line) => line.split(" ").slice(1));
  assert.equal(a.length, 2);
  assert.equal(a[1], b[0]);
});

test("new texts do not lie across lines, but may be inside of shapes", () => {
  const read = (shapes) =>
    readEdit(svg(shapes), drawing, { whole: true }).shapes.map(
      ({ element }) => element,
    );
  const text = '<text x="40" y="60" font-size="10" fill="#ffffff">hello</text>';
  const [line, moved] = read(`<path d="M0 57 H100" stroke="#ffffff"/>${text}`);
  const box = boundsOf(moved);
  const y = boundsOf(line).minY;
  assert.ok(box.maxY <= y + 3 || box.minY >= y - 3, JSON.stringify([box, y]));
  const [free] = read(text);
  const [, inside] = read(
    `<rect x="20" y="30" width="70" height="50" fill="#224466"/>${text}`,
  );
  near(inside.x, free.x, 0.01);
  near(inside.y, free.y, 0.01);
});
