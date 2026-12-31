import test from "node:test";
import assert from "node:assert/strict";
import {
  exportSvg,
  inkLineArt,
  isLight,
  onLightBackground,
} from "../dist/index.js";

const line = { id: "l", type: "line", x1: 0, y1: 0, x2: 9, y2: 9 };
const text = { id: "t", type: "text", x: 0, y: 0, content: "Hi" };

test("only the default color changes on a light background", () => {
  const white = { ...line, strokeColor: "#ffffff" };
  assert.equal(onLightBackground(white).strokeColor, "#1e1e24");
  assert.equal(white.strokeColor, "#ffffff");
  assert.equal(onLightBackground(white), onLightBackground(white));
  const red = { ...line, strokeColor: "#ff6b6b" };
  assert.equal(onLightBackground(red), red);
});

test("text in a box and white in illustrations stay as they are", () => {
  const ink = { ...text, strokeColor: "#f4f4f5" };
  assert.equal(onLightBackground(ink).strokeColor, "#1e1e24");
  const inBox = { ...ink, groupId: "box" };
  assert.equal(onLightBackground(inBox), inBox);
  const art = {
    id: "p",
    type: "vectorPath",
    x: 0,
    y: 0,
    commands: [],
    strokeColor: "#ffffff",
    groupId: "art",
  };
  assert.equal(onLightBackground(art), art);
});

test("exports follow their background", () => {
  const white = { ...line, strokeColor: "#ffffff" };
  assert.ok(isLight("#faf5e6") && !isLight("#0b1a33"));
  assert.match(
    exportSvg([white], { background: "#ffffff" }),
    /stroke="#1e1e24"/,
  );
  assert.match(
    exportSvg([white], { background: "#000000" }),
    /stroke="#ffffff"/,
  );
});

test("line drawings go with the background, filled ones stay", () => {
  const path = {
    id: "p",
    type: "vectorPath",
    x: 0,
    y: 0,
    commands: [],
    groupId: "art",
  };
  const label = { ...text, groupId: "art", fillColor: "#222222" };
  const black = { ...path, strokeColor: "#111" };
  const red = { ...path, strokeColor: "#dc3545" };
  const [line, words, accent] = inkLineArt([black, label, red]);
  assert.equal(onLightBackground(line).strokeColor, "#1e1e24");
  assert.equal(onLightBackground(words).fillColor, "#1e1e24");
  assert.ok(isLight(line.strokeColor) && isLight(words.fillColor));
  assert.equal(accent, red);
  const art = [black, { ...path, fillColor: "#ef4444" }];
  assert.equal(inkLineArt(art), art);
});
