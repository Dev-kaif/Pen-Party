import { isLight, onLightBackground } from "./background.js";
import { controlOf, type Line } from "./curve.js";
import type { CanvasElement, PathCommand, Point } from "./elements.js";
import { arrowHead } from "./arrow.js";
import {
  boundsOf,
  centerOf,
  geometryBoundsOf,
  unionBounds,
} from "./geometry.js";
import { mathematicalAsPath } from "./math.js";
import { fontFamilyOf, measureText, usesDefaultFont } from "./text.js";
import { freehandPathData } from "./tools.js";
import { SaxesParser } from "saxes";

const MAX_SVG_BYTES = 5 * 1024 * 1024;
const MAX_ELEMENTS = 1000;
const MAX_COMMANDS = 50_000;
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const PRESENTATION = [
  "fill",
  "stroke",
  "stroke-width",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "fill-rule",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
] as const;
const STYLE_PROPERTIES = new Set([
  ...PRESENTATION,
  "font-size",
  "font-family",
  "font-weight",
  "text-anchor",
]);
// These text-only properties do not alter glyph content or layout bounds enough
// to justify rejecting otherwise valid editable artwork. Their loss is reported.
const DEGRADABLE_TEXT_STYLES = new Set([
  "letter-spacing",
  "word-spacing",
  "text-decoration",
  "font-style",
]);
type SvgNode = {
  localName: string;
  namespaceURI: string;
  attributes: { name: string; value: string }[];
  children: SvgNode[];
  textContent: string;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
};

function parseSvgDocument(source: string): SvgNode {
  const parser = new SaxesParser({ xmlns: true });
  const roots: SvgNode[] = [];
  const stack: SvgNode[] = [];
  parser.on("doctype", () => {
    throw new Error("SVG DOCTYPE declarations are not allowed");
  });
  parser.on("processinginstruction", ({ target }) => {
    throw new Error(`SVG processing instruction is not allowed: <?${target}?>`);
  });
  parser.on("error", (error) => {
    throw new Error(`Malformed SVG XML: ${error.message}`);
  });
  const appendText = (text: string) => {
    if (stack.length) stack.at(-1)!.textContent += text;
    else if (text.trim())
      throw new Error("Text is not allowed outside the SVG root");
  };
  parser.on("text", appendText);
  parser.on("cdata", appendText);
  let elementCount = 0;
  parser.on("opentag", (tag) => {
    if (++elementCount > MAX_ELEMENTS + 1)
      throw new Error("SVG contains too many XML elements");
    const attrs = Object.values(tag.attributes).map((attribute) => ({
      name: attribute.name,
      value: attribute.value,
    }));
    const node: SvgNode = {
      localName: tag.local,
      namespaceURI: tag.uri,
      attributes: attrs,
      children: [],
      textContent: "",
      getAttribute(name) {
        return (
          attrs.find((attribute) => attribute.name === name)?.value ?? null
        );
      },
      hasAttribute(name) {
        return attrs.some((attribute) => attribute.name === name);
      },
    };
    if (stack.length) stack.at(-1)!.children.push(node);
    else roots.push(node);
    stack.push(node);
  });
  parser.on("closetag", () => {
    const closed = stack.pop();
    if (closed && stack.length) stack.at(-1)!.textContent += closed.textContent;
  });
  try {
    parser.write(source).close();
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error("Malformed SVG XML");
  }
  if (roots.length !== 1)
    throw new Error("SVG must contain exactly one root element");
  return roots[0]!;
}
function validateStyleValue(key: string, value: string) {
  if (!STYLE_PROPERTIES.has(key))
    throw new Error(`Unsupported SVG style property: ${key}`);
  if (/url\s*\(|[<>]|\\/i.test(value))
    throw new Error(`Unsafe SVG style value for ${key}`);
  if (
    ["opacity", "fill-opacity", "stroke-opacity"].includes(key) &&
    (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1)
  )
    throw new Error(`Invalid SVG ${key}`);
  if (
    ["stroke-width", "font-size"].includes(key) &&
    (!Number.isFinite(Number(value)) ||
      Number(value) < 0 ||
      (key === "font-size" && Number(value) === 0))
  )
    throw new Error(`Invalid SVG ${key}`);
  if (
    ["fill", "stroke"].includes(key) &&
    value !== "none" &&
    value !== "currentColor" &&
    !/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value) &&
    !/^(black|white|red|green|blue|yellow|gray|grey|transparent)$/i.test(value)
  )
    throw new Error(`Unsupported SVG paint value for ${key}: ${value}`);
  if (key === "fill-rule" && !["nonzero", "evenodd"].includes(value))
    throw new Error("Invalid SVG fill-rule");
  if (key === "stroke-linecap" && !["butt", "round", "square"].includes(value))
    throw new Error("Invalid SVG stroke-linecap");
  if (key === "stroke-dasharray" && !/^(none|[\d.\s,]{1,200})$/.test(value))
    throw new Error("Invalid SVG stroke-dasharray");
  if (key === "stroke-linejoin" && !["bevel", "round", "miter"].includes(value))
    throw new Error("Invalid SVG stroke-linejoin");
  if (key === "font-family" && !/^[\w ,"'-]{1,100}$/.test(value))
    throw new Error("Unsupported SVG font-family");
  if (
    key === "font-weight" &&
    ![
      "normal",
      "bold",
      "100",
      "200",
      "300",
      "400",
      "500",
      "600",
      "700",
      "800",
      "900",
    ].includes(value)
  )
    throw new Error("Unsupported SVG font-weight");
  if (key === "text-anchor" && !["start", "middle", "end"].includes(value))
    throw new Error("Invalid SVG text-anchor");
}
function validateDegradableTextStyle(property: string, value: string) {
  if (
    (property === "letter-spacing" || property === "word-spacing") &&
    !/^[+-]?(?:\d*\.)?\d+(?:px|pt|em|ex|%)?$/i.test(value.trim())
  )
    throw new Error(`Invalid SVG ${property} value: ${value}`);
  if (
    property === "text-decoration" &&
    !/^(none|underline|overline|line-through)(\s+(underline|overline|line-through))*$/i.test(
      value.trim(),
    )
  )
    throw new Error(`Invalid SVG text-decoration value: ${value}`);
  if (
    property === "font-style" &&
    !/^(normal|italic|oblique)$/i.test(value.trim())
  )
    throw new Error(`Invalid SVG font-style value: ${value}`);
}
function normalizePaint(value: string) {
  if (/^#[\da-f]{3}$/i.test(value))
    return `#${[...value.slice(1)].map((channel) => channel + channel).join("")}`;
  if (/^#[\da-f]{4}$/i.test(value))
    return `#${[...value.slice(1)].map((channel) => channel + channel).join("")}`;
  return value;
}
type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
const transformPoint = (m: Matrix, x: number, y: number) => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
});

function transformAttribute(value: string | null, parent: Matrix): Matrix {
  if (!value) return parent;
  const matcher = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/g;
  let result = parent;
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(value))) {
    const n = match[2]!
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (n.some((value) => !Number.isFinite(value)))
      throw new Error("Invalid SVG transform");
    let next: Matrix;
    if (match[1] === "matrix" && n.length === 6) next = n as Matrix;
    else if (match[1] === "translate" && (n.length === 1 || n.length === 2))
      next = [1, 0, 0, 1, n[0]!, n[1] ?? 0];
    else if (match[1] === "scale" && (n.length === 1 || n.length === 2))
      next = [n[0]!, 0, 0, n[1] ?? n[0]!, 0, 0];
    else if (match[1] === "rotate" && (n.length === 1 || n.length === 3)) {
      const r = (n[0]! * Math.PI) / 180,
        c = Math.cos(r),
        s = Math.sin(r);
      const cx = n[1] ?? 0,
        cy = n[2] ?? 0;
      next = multiply(
        [1, 0, 0, 1, cx, cy],
        multiply([c, s, -s, c, 0, 0], [1, 0, 0, 1, -cx, -cy]),
      );
    } else throw new Error("Unsupported SVG transform");
    result = multiply(result, next);
  }
  if (value.replace(matcher, "").replace(/[\s,]+/g, ""))
    throw new Error("Unsupported SVG transform syntax");
  if (
    [result[0], result[1], result[2], result[3], result[4], result[5]].some(
      (n) => !Number.isFinite(n) || Math.abs(n) > 100_000,
    )
  )
    throw new Error("SVG transform exceeds the supported coordinate range");
  return result;
}

function arcToCubics(
  x1: number,
  y1: number,
  rxValue: number,
  ryValue: number,
  rotation: number,
  largeArc: number,
  sweep: number,
  x2: number,
  y2: number,
): PathCommand[] {
  let rx = Math.abs(rxValue),
    ry = Math.abs(ryValue);
  if (x1 === x2 && y1 === y2) return [];
  if (rx === 0 || ry === 0) return [{ command: "L", x: x2, y: y2 }];
  const phi = (rotation * Math.PI) / 180,
    cosPhi = Math.cos(phi),
    sinPhi = Math.sin(phi),
    dx = (x1 - x2) / 2,
    dy = (y1 - y2) / 2,
    xp = cosPhi * dx + sinPhi * dy,
    yp = -sinPhi * dx + cosPhi * dy;
  const scale = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (scale > 1) {
    const factor = Math.sqrt(scale);
    rx *= factor;
    ry *= factor;
  }
  const numerator = Math.max(
    0,
    rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp,
  );
  const denominator = rx * rx * yp * yp + ry * ry * xp * xp;
  const sign = largeArc === sweep ? -1 : 1;
  const coefficient =
    denominator === 0 ? 0 : sign * Math.sqrt(numerator / denominator);
  const cxp = (coefficient * rx * yp) / ry;
  const cyp = (-coefficient * ry * xp) / rx;
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) =>
    Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const ux = (xp - cxp) / rx,
    uy = (yp - cyp) / ry,
    vx = (-xp - cxp) / rx,
    vy = (-yp - cyp) / ry;
  const start = angle(1, 0, ux, uy);
  let delta = angle(ux, uy, vx, vy);
  if (!sweep && delta > 0) delta -= Math.PI * 2;
  if (sweep && delta < 0) delta += Math.PI * 2;
  const count = Math.ceil(Math.abs(delta) / (Math.PI / 2));
  if (count > 4)
    throw new Error("SVG arc conversion exceeded its segment limit");
  const point = (theta: number) => ({
    x: cx + rx * cosPhi * Math.cos(theta) - ry * sinPhi * Math.sin(theta),
    y: cy + rx * sinPhi * Math.cos(theta) + ry * cosPhi * Math.sin(theta),
  });
  const derivative = (theta: number) => ({
    x: -rx * cosPhi * Math.sin(theta) - ry * sinPhi * Math.cos(theta),
    y: -rx * sinPhi * Math.sin(theta) + ry * cosPhi * Math.cos(theta),
  });
  const result: PathCommand[] = [];
  for (let index = 0; index < count; index++) {
    const a = start + (delta * index) / count;
    const b = start + (delta * (index + 1)) / count;
    const factor = (4 / 3) * Math.tan((b - a) / 4);
    const p0 = point(a),
      p1 = point(b),
      d0 = derivative(a),
      d1 = derivative(b);
    result.push({
      command: "C",
      x1: p0.x + factor * d0.x,
      y1: p0.y + factor * d0.y,
      x2: p1.x - factor * d1.x,
      y2: p1.y - factor * d1.y,
      x: index === count - 1 ? x2 : p1.x,
      y: index === count - 1 ? y2 : p1.y,
    });
  }
  return result;
}

function parsePath(data: string): PathCommand[] {
  const tokenPattern = /[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?|[a-zA-Z]/g;
  const tokens = data.match(tokenPattern) ?? [];
  if (data.replace(tokenPattern, "").replace(/[\s,]+/g, ""))
    throw new Error("SVG path contains invalid syntax");
  if (tokens.length > MAX_COMMANDS * 7)
    throw new Error("SVG path is too complex");
  const out: PathCommand[] = [];
  let i = 0,
    command = "",
    x = 0,
    y = 0,
    sx = 0,
    sy = 0;
  let previous = "",
    lastC = { x: 0, y: 0 },
    lastQ = { x: 0, y: 0 };
  const isCommand = (v: string | undefined) =>
    Boolean(v && /^[a-zA-Z]$/.test(v));
  const take = () => {
    if (i >= tokens.length || isCommand(tokens[i]))
      throw new Error("SVG path is missing command parameters");
    const v = Number(tokens[i++]);
    if (!Number.isFinite(v) || Math.abs(v) > 100_000)
      throw new Error("SVG path number exceeds the supported coordinate range");
    return v;
  };
  const point = (relative: boolean) => {
    const px = take(),
      py = take();
    return { x: relative ? x + px : px, y: relative ? y + py : py };
  };
  while (i < tokens.length) {
    if (isCommand(tokens[i]!)) command = tokens[i++]!;
    if (!command) throw new Error("SVG path must start with a command");
    const relative = command === command.toLowerCase(),
      upper = command.toUpperCase();
    if (!"MLHVCSQTAZ".includes(upper))
      throw new Error(`Unsupported SVG path command: ${command}`);
    if (upper === "Z") {
      out.push({ command: "Z" });
      x = sx;
      y = sy;
      previous = "Z";
      command = "";
      continue;
    }
    let firstMove = upper === "M";
    let consumed = false;
    while (i < tokens.length && !isCommand(tokens[i])) {
      consumed = true;
      const startX = x,
        startY = y;
      let end: { x: number; y: number };
      if (upper === "M" || upper === "L") {
        end = point(relative);
        out.push({ command: firstMove ? "M" : "L", ...end });
        if (firstMove) {
          sx = end.x;
          sy = end.y;
          firstMove = false;
        }
      } else if (upper === "H" || upper === "V") {
        const n = take();
        end =
          upper === "H"
            ? { x: relative ? x + n : n, y }
            : { x, y: relative ? y + n : n };
        out.push({ command: "L", ...end });
      } else if (upper === "C" || upper === "S") {
        const c1 =
          upper === "S"
            ? previous === "C" || previous === "S"
              ? { x: 2 * x - lastC.x, y: 2 * y - lastC.y }
              : { x, y }
            : point(relative);
        const c2 = point(relative);
        end = point(relative);
        out.push({
          command: "C",
          x1: c1.x,
          y1: c1.y,
          x2: c2.x,
          y2: c2.y,
          x: end.x,
          y: end.y,
        });
        lastC = c2;
      } else if (upper === "Q" || upper === "T") {
        const c =
          upper === "T"
            ? previous === "Q" || previous === "T"
              ? { x: 2 * x - lastQ.x, y: 2 * y - lastQ.y }
              : { x, y }
            : point(relative);
        end = point(relative);
        out.push({ command: "Q", x1: c.x, y1: c.y, x: end.x, y: end.y });
        lastQ = c;
      } else {
        const rx = take(),
          ry = take(),
          angle = take(),
          large = take(),
          sweep = take();
        if ((large !== 0 && large !== 1) || (sweep !== 0 && sweep !== 1))
          throw new Error("SVG arc flags must be 0 or 1");
        end = point(relative);
        out.push(
          ...arcToCubics(x, y, rx, ry, angle, large, sweep, end.x, end.y),
        );
      }
      x = end.x;
      y = end.y;
      if (upper !== "C" && upper !== "S") lastC = { x: startX, y: startY };
      if (upper !== "Q" && upper !== "T") lastQ = { x: startX, y: startY };
      previous = upper;
      if (out.length > MAX_COMMANDS) throw new Error("SVG path is too complex");
    }
    if (!consumed) throw new Error("SVG path command has no parameters");
    if (upper === "M") command = relative ? "l" : "L";
  }
  return out;
}

function pointsAttribute(value: string): Point[] {
  const numbers = value
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (
    numbers.length < 4 ||
    numbers.length % 2 ||
    numbers.some((n) => !Number.isFinite(n) || Math.abs(n) > 100_000)
  )
    throw new Error("Invalid SVG points");
  return Array.from({ length: numbers.length / 2 }, (_, i) => ({
    x: numbers[i * 2]!,
    y: numbers[i * 2 + 1]!,
  }));
}

/** Maps any dash pattern to the closest of the two styles the canvas has. */
function dashStyle(value: string | undefined) {
  const first = Number.parseFloat(value ?? "");
  if (!Number.isFinite(first)) return {};
  return {
    strokeStyle: first < 0.5 ? ("dotted" as const) : ("dashed" as const),
  };
}
function elementStyle(node: SvgNode, inherited: Record<string, string>) {
  const style = { ...inherited };
  for (const key of STYLE_PROPERTIES) {
    const value = node.getAttribute(key);
    if (value !== null) style[key] = value;
  }
  const declarations = node.getAttribute("style");
  if (declarations) {
    for (const declaration of declarations.split(";")) {
      if (!declaration.trim()) continue;
      const colon = declaration.indexOf(":");
      if (colon < 1) throw new Error("Malformed SVG style declaration");
      const key = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      validateStyleValue(key, value);
      style[key] = value;
    }
  }
  if (
    node.hasAttribute("opacity") ||
    /(?:^|;)\s*opacity\s*:/i.test(declarations ?? "")
  ) {
    const own = Number(style.opacity);
    const parent = Number(inherited.opacity ?? 1);
    if (!Number.isFinite(own) || own < 0 || own > 1)
      throw new Error("Invalid SVG opacity");
    style.opacity = String(parent * own);
  }
  for (const key of ["fill", "stroke"] as const)
    if (style[key]) style[key] = normalizePaint(style[key]!);
  return style;
}

function validateImportAttributes(node: SvgNode) {
  const tag = node.localName;
  const common = new Set([
    ...PRESENTATION,
    "style",
    "class",
    "transform",
    "id",
    "font-size",
    "font-family",
    "font-weight",
    "text-anchor",
  ]);
  const byTag: Record<string, Set<string>> = {
    svg: new Set([
      ...common,
      "xmlns",
      "version",
      "viewBox",
      "width",
      "height",
      "preserveAspectRatio",
      "xmlns:svg",
      "xmlns:xlink",
    ]),
    g: common,
    path: new Set([...common, "d"]),
    rect: new Set([...common, "x", "y", "width", "height", "rx", "ry"]),
    circle: new Set([...common, "cx", "cy", "r"]),
    ellipse: new Set([...common, "cx", "cy", "rx", "ry"]),
    line: new Set([...common, "x1", "y1", "x2", "y2"]),
    polygon: new Set([...common, "points"]),
    polyline: new Set([...common, "points"]),
    text: new Set([
      ...common,
      "x",
      "y",
      "dx",
      "dy",
      "font-size",
      "font-family",
      "font-weight",
      "text-anchor",
      "xml:space",
    ]),
    tspan: new Set(["xmlns", "xmlns:svg"]),
  };
  if (!byTag[tag]) throw new Error(`Unsupported SVG element: <${tag}>`);
  for (const attribute of Array.from(node.attributes)) {
    if (["xmlns", "xmlns:svg", "xmlns:xlink"].includes(attribute.name)) {
      const expectedNamespace =
        attribute.name === "xmlns:xlink"
          ? "http://www.w3.org/1999/xlink"
          : SVG_NAMESPACE;
      if (tag !== "svg" || attribute.value !== expectedNamespace)
        throw new Error(
          `Unsupported SVG namespace declaration: ${attribute.name}`,
        );
      continue;
    }
    if (!byTag[tag]!.has(attribute.name))
      throw new Error(
        `Unsupported SVG attribute "${attribute.name}" on <${tag}>`,
      );
    if (STYLE_PROPERTIES.has(attribute.name))
      validateStyleValue(attribute.name, attribute.value);
    if (
      attribute.name === "xml:space" &&
      !["default", "preserve"].includes(attribute.value)
    )
      throw new Error("Unsupported SVG xml:space value");
  }
  if (
    tag === "tspan" &&
    (node.attributes.length > 0 || node.children.length > 0)
  )
    throw new Error("Positioned or styled SVG <tspan> is not supported");
}

function normalizeDegradableStyles(node: SvgNode, warnings: string[]) {
  const warn = (property: string) => {
    const message = `Ignored cosmetic SVG text style "${property}" on <${node.localName}>; native canvas text does not support it.`;
    if (!warnings.includes(message)) warnings.push(message);
  };
  for (let index = node.attributes.length - 1; index >= 0; index--) {
    const attribute = node.attributes[index]!;
    const property = attribute.name.toLowerCase();
    if (!DEGRADABLE_TEXT_STYLES.has(property)) continue;
    if (
      node.localName !== "text" &&
      node.localName !== "g" &&
      node.localName !== "svg"
    )
      throw new Error(
        `SVG text style "${attribute.name}" is not valid on <${node.localName}>`,
      );
    validateDegradableTextStyle(property, attribute.value);
    node.attributes.splice(index, 1);
    warn(attribute.name);
  }
  const style = node.attributes.find((attribute) => attribute.name === "style");
  if (!style) return;
  const kept: string[] = [];
  for (const declaration of style.value.split(";")) {
    if (!declaration.trim()) continue;
    const colon = declaration.indexOf(":");
    if (colon < 1) throw new Error("Malformed SVG style declaration");
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (!DEGRADABLE_TEXT_STYLES.has(property)) {
      kept.push(declaration.trim());
      continue;
    }
    if (
      node.localName !== "text" &&
      node.localName !== "g" &&
      node.localName !== "svg"
    )
      throw new Error(
        `SVG text style "${property}" is not valid on <${node.localName}>`,
      );
    validateDegradableTextStyle(property, value);
    warn(property);
  }
  style.value = kept.join(";");
}

type SvgClassRule = {
  selectors: Set<string>;
  declarations: [string, string][];
};
function parseClassStylesheet(css: string): SvgClassRule[] {
  if (css.length > 50_000)
    throw new Error("SVG class stylesheet exceeds the size limit");
  const rules: SvgClassRule[] = [];
  let index = 0;
  const skipTrivia = () => {
    while (index < css.length) {
      if (/\s/.test(css[index]!)) {
        index++;
        continue;
      }
      if (css.startsWith("/*", index)) {
        const end = css.indexOf("*/", index + 2);
        if (end < 0) throw new Error("Unterminated CSS comment in SVG <style>");
        index = end + 2;
        continue;
      }
      break;
    }
  };
  while (index < css.length) {
    skipTrivia();
    if (index >= css.length) break;
    // Our own exports bring their font. Text keeps its name only.
    if (css.startsWith("@font-face", index)) {
      const end = css.indexOf("}", index);
      if (end < 0) throw new Error("Unterminated @font-face in SVG <style>");
      index = end + 1;
      continue;
    }
    const open = css.indexOf("{", index);
    if (open < 0)
      throw new Error("Malformed SVG class stylesheet: expected a rule block");
    const selectorText = css.slice(index, open).trim();
    const selectors = selectorText
      .split(",")
      .map((selector) => selector.trim());
    if (
      !selectors.length ||
      selectors.some((selector) => !/^\.[A-Za-z_][\w-]*$/.test(selector))
    )
      throw new Error(
        `Unsupported SVG stylesheet selector: ${selectorText || "<empty>"}`,
      );
    const close = css.indexOf("}", open + 1);
    const nested = css.indexOf("{", open + 1);
    if (close < 0 || (nested >= 0 && nested < close))
      throw new Error(`Malformed SVG stylesheet rule: ${selectorText}`);
    const declarations: [string, string][] = [];
    for (const part of css.slice(open + 1, close).split(";")) {
      if (!part.trim()) continue;
      const colon = part.indexOf(":");
      if (colon < 1)
        throw new Error(
          `Malformed declaration in SVG stylesheet rule ${selectorText}`,
        );
      const property = part.slice(0, colon).trim().toLowerCase();
      const value = part.slice(colon + 1).trim();
      if (DEGRADABLE_TEXT_STYLES.has(property))
        validateDegradableTextStyle(property, value);
      else validateStyleValue(property, value);
      declarations.push([property, value]);
      if (declarations.length > 64)
        throw new Error("SVG stylesheet rule has too many declarations");
    }
    if (!declarations.length)
      throw new Error(`Empty SVG stylesheet rule: ${selectorText}`);
    rules.push({
      selectors: new Set(selectors.map((selector) => selector.slice(1))),
      declarations,
    });
    if (rules.length > 1000)
      throw new Error("SVG stylesheet has too many rules");
    index = close + 1;
  }
  return rules;
}

function compileClassStyles(root: SvgNode) {
  const rules: SvgClassRule[] = [];
  const extract = (parent: SvgNode) => {
    parent.children = parent.children.filter((node) => {
      if (node.localName !== "defs") {
        extract(node);
        return true;
      }
      if (node.attributes.length)
        throw new Error("Attributes on SVG <defs> are not supported");
      for (const definition of node.children) {
        if (definition.localName !== "style")
          throw new Error(
            `Unsupported SVG definition <${definition.localName}> inside <defs>; only simple class styles are supported`,
          );
        if (definition.attributes.length || definition.children.length)
          throw new Error(
            "SVG <style> elements must contain plain stylesheet text only",
          );
        rules.push(...parseClassStylesheet(definition.textContent));
      }
      return false;
    });
  };
  extract(root);
  const definedClasses = new Set(rules.flatMap((rule) => [...rule.selectors]));
  const apply = (node: SvgNode) => {
    const names = new Set(
      (node.getAttribute("class") ?? "").trim().split(/\s+/).filter(Boolean),
    );
    for (const name of names)
      if (!definedClasses.has(name))
        throw new Error(
          `SVG class "${name}" used on <${node.localName}> has no supported definition`,
        );
    const declarations = rules
      .filter((rule) =>
        [...rule.selectors].some((selector) => names.has(selector)),
      )
      .flatMap((rule) =>
        rule.declarations.map(([property, value]) => `${property}:${value}`),
      );
    if (declarations.length) {
      const inline = node.getAttribute("style");
      const styleAttribute = node.attributes.find(
        (attribute) => attribute.name === "style",
      );
      const value = [...declarations, inline].filter(Boolean).join(";");
      if (styleAttribute) styleAttribute.value = value;
      else node.attributes.push({ name: "style", value });
    }
    for (const child of node.children) apply(child);
  };
  apply(root);
}

/** Securely compiles supported SVG into editable elements and explicit cosmetic degradations. */
export function compileSvg(
  source: string,
  /** Also gets the id in the source, of the shape or the group it is in. */
  createId: (sourceId?: string) => string = () => crypto.randomUUID(),
): { elements: CanvasElement[]; warnings: string[] } {
  if (new TextEncoder().encode(source).byteLength > MAX_SVG_BYTES)
    throw new Error("SVG exceeds the 5 MB import limit");
  const root = parseSvgDocument(source);
  if (root.localName !== "svg")
    throw new Error(`Unsupported SVG root element <${root.localName}>`);
  compileClassStyles(root);
  const svgNodes: SvgNode[] = [];
  const collect = (node: SvgNode) => {
    svgNodes.push(node);
    for (const child of node.children) collect(child);
  };
  collect(root);
  const warnings: string[] = [];
  for (const node of svgNodes) {
    if (node.namespaceURI && node.namespaceURI !== SVG_NAMESPACE)
      throw new Error(`Unsupported SVG namespace on <${node.localName}>`);
    normalizeDegradableStyles(node, warnings);
    for (const attr of Array.from(node.attributes)) {
      if (/^on/i.test(attr.name))
        throw new Error(`SVG event handler is not allowed: ${attr.name}`);
      if (attr.name === "href" || attr.name.endsWith(":href"))
        throw new Error("SVG references are not supported");
      if (/url\s*\(/i.test(attr.value))
        throw new Error(
          `SVG resource reference is not allowed in attribute "${attr.name}" on <${node.localName}>`,
        );
    }
    validateImportAttributes(node);
  }
  const viewBox = root
    .getAttribute("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  let viewMatrix: Matrix = IDENTITY;
  if (viewBox) {
    if (
      viewBox.length !== 4 ||
      viewBox.some((n) => !Number.isFinite(n) || Math.abs(n) > 100_000) ||
      viewBox[2]! <= 0 ||
      viewBox[3]! <= 0
    )
      throw new Error("Invalid SVG viewBox");
    const width =
      Number.parseFloat(root.getAttribute("width") ?? "") || viewBox[2]!;
    const height =
      Number.parseFloat(root.getAttribute("height") ?? "") || viewBox[3]!;
    let sx = width / viewBox[2]!,
      sy = height / viewBox[3]!;
    const aspect = root.getAttribute("preserveAspectRatio") ?? "xMidYMid meet";
    let ox = 0,
      oy = 0;
    if (aspect !== "none") {
      const [alignment, fit = "meet"] = aspect.trim().split(/\s+/);
      if (
        !/^x(?:Min|Mid|Max)Y(?:Min|Mid|Max)$/.test(alignment!) ||
        !["meet", "slice"].includes(fit)
      )
        throw new Error("Unsupported SVG preserveAspectRatio value");
      const scale = fit === "slice" ? Math.max(sx, sy) : Math.min(sx, sy);
      const spareX = width - viewBox[2]! * scale;
      const spareY = height - viewBox[3]! * scale;
      ox = alignment!.startsWith("xMin")
        ? 0
        : alignment!.startsWith("xMax")
          ? spareX
          : spareX / 2;
      oy = alignment!.endsWith("YMin")
        ? 0
        : alignment!.endsWith("YMax")
          ? spareY
          : spareY / 2;
      sx = scale;
      sy = scale;
    }
    viewMatrix = [sx, 0, 0, sy, ox - viewBox[0]! * sx, oy - viewBox[1]! * sy];
  }
  const elements: CanvasElement[] = [];
  let totalCommands = 0;
  const walk = (
    node: SvgNode,
    matrix: Matrix,
    inherited: Record<string, string>,
    group?: string,
  ) => {
    const owner = node.getAttribute("id") ?? group;
    if (elements.length >= MAX_ELEMENTS)
      throw new Error("SVG contains too many vector elements");
    const tag = node.localName;
    if (tag === "g" || tag === "svg") {
      const style = elementStyle(node, inherited);
      const next = transformAttribute(node.getAttribute("transform"), matrix);
      for (const child of node.children) walk(child, next, style, owner);
      return;
    }
    if (tag === "tspan") return;
    let commands: PathCommand[] = [];
    const n = (key: string) => {
      const value = Number(node.getAttribute(key));
      if (!Number.isFinite(value) || Math.abs(value) > 100_000)
        throw new Error(`Invalid or excessive SVG coordinate in "${key}"`);
      return value;
    };
    if (tag === "path") commands = parsePath(node.getAttribute("d") ?? "");
    else if (tag === "rect") {
      const x = n("x"),
        y = n("y"),
        w = n("width"),
        h = n("height"),
        rxAttr = node.getAttribute("rx"),
        ryAttr = node.getAttribute("ry");
      if (w < 0 || h < 0) throw new Error("Invalid SVG rectangle");
      let rx = rxAttr === null ? (ryAttr === null ? 0 : n("ry")) : n("rx");
      let ry = ryAttr === null ? rx : n("ry");
      if (rx < 0 || ry < 0)
        throw new Error("Invalid rounded SVG rectangle radius");
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      if (!rx || !ry) {
        commands = [
          { command: "M", x, y },
          { command: "L", x: x + w, y },
          { command: "L", x: x + w, y: y + h },
          { command: "L", x, y: y + h },
          { command: "Z" },
        ];
      } else {
        const k = 0.5522847498307936;
        commands = [
          { command: "M", x: x + rx, y },
          { command: "L", x: x + w - rx, y },
          {
            command: "C",
            x1: x + w - rx + k * rx,
            y1: y,
            x2: x + w,
            y2: y + ry - k * ry,
            x: x + w,
            y: y + ry,
          },
          { command: "L", x: x + w, y: y + h - ry },
          {
            command: "C",
            x1: x + w,
            y1: y + h - ry + k * ry,
            x2: x + w - rx + k * rx,
            y2: y + h,
            x: x + w - rx,
            y: y + h,
          },
          { command: "L", x, y: y + h },
          {
            command: "C",
            x1: x + rx - k * rx,
            y1: y + h,
            x2: x,
            y2: y + h - ry + k * ry,
            x,
            y: y + h - ry,
          },
          { command: "L", x, y: y + ry },
          {
            command: "C",
            x1: x,
            y1: y + ry - k * ry,
            x2: x + rx - k * rx,
            y2: y,
            x: x + rx,
            y,
          },
          { command: "Z" },
        ];
      }
    } else if (tag === "line") {
      commands = [
        { command: "M", x: n("x1"), y: n("y1") },
        { command: "L", x: n("x2"), y: n("y2") },
      ];
    } else if (tag === "polygon" || tag === "polyline") {
      const pts = pointsAttribute(node.getAttribute("points") ?? "");
      commands = pts.map(
        (p, i) => ({ command: i ? "L" : "M", x: p.x, y: p.y }) as PathCommand,
      );
      if (tag === "polygon") commands.push({ command: "Z" });
    } else if (tag === "circle" || tag === "ellipse") {
      const cx = n("cx"),
        cy = n("cy"),
        rx = tag === "circle" ? n("r") : n("rx"),
        ry = tag === "circle" ? rx : n("ry");
      if (rx < 0 || ry < 0) throw new Error("Invalid SVG ellipse");
      const k = 0.5522847498307936;
      commands = [
        { command: "M", x: cx + rx, y: cy },
        {
          command: "C",
          x1: cx + rx,
          y1: cy + k * ry,
          x2: cx + k * rx,
          y2: cy + ry,
          x: cx,
          y: cy + ry,
        },
        {
          command: "C",
          x1: cx - k * rx,
          y1: cy + ry,
          x2: cx - rx,
          y2: cy + k * ry,
          x: cx - rx,
          y: cy,
        },
        {
          command: "C",
          x1: cx - rx,
          y1: cy - k * ry,
          x2: cx - k * rx,
          y2: cy - ry,
          x: cx,
          y: cy - ry,
        },
        {
          command: "C",
          x1: cx + k * rx,
          y1: cy - ry,
          x2: cx + rx,
          y2: cy - k * ry,
          x: cx + rx,
          y: cy,
        },
        { command: "Z" },
      ];
    } else if (tag === "text") {
      const tx = n("x") + n("dx"),
        ty = n("y") + n("dy");
      const transformed = transformPoint(matrix, tx, ty);
      const scaleX = Math.hypot(matrix[0], matrix[1]);
      const scaleY = Math.hypot(matrix[2], matrix[3]);
      const skew = Math.abs(matrix[0] * matrix[2] + matrix[1] * matrix[3]);
      if (skew > 1e-6 || Math.abs(scaleX - scaleY) > 1e-6)
        throw new Error(
          "Non-uniform or skewed transforms on SVG text are not supported",
        );
      if (Math.abs(matrix[1]) > 1e-6 || Math.abs(matrix[2]) > 1e-6)
        throw new Error(
          "Rotated SVG text is not supported; convert it to an outlined path first",
        );
      const style = elementStyle(node, inherited);
      const content = node.textContent ?? "";
      if (content.length > 2000)
        throw new Error("SVG text exceeds the content limit");
      const fill = style.fill ?? "#000000",
        stroke = style.stroke ?? "none";
      const fontSize =
        Number(style["font-size"] ?? node.getAttribute("font-size") ?? 16) *
        scaleX;
      const fontFamily =
        style["font-family"] ??
        node.getAttribute("font-family") ??
        "sans-serif";
      const weight =
        style["font-weight"] ?? node.getAttribute("font-weight") ?? "normal";
      const anchor =
        style["text-anchor"] ?? node.getAttribute("text-anchor") ?? "start";
      if (
        !Number.isFinite(fontSize) ||
        fontSize <= 0 ||
        fontSize > 512 ||
        !/^[\w ,"'-]{1,100}$/.test(fontFamily) ||
        ![
          "normal",
          "bold",
          "100",
          "200",
          "300",
          "400",
          "500",
          "600",
          "700",
          "800",
          "900",
        ].includes(weight) ||
        !["start", "middle", "end"].includes(anchor)
      )
        throw new Error("Unsupported SVG text styling");
      const opacity = Number(style.opacity ?? 1);
      elements.push({
        id: createId(owner),
        type: "text",
        x: transformed.x,
        y: transformed.y,
        content,
        fillColor:
          fill === "none"
            ? undefined
            : fill === "currentColor"
              ? "#000000"
              : fill,
        strokeColor:
          stroke === "none"
            ? undefined
            : stroke === "currentColor"
              ? "#000000"
              : stroke,
        strokeWidth: Number(style["stroke-width"] ?? 1),
        opacity,
        fillOpacity: Number(style["fill-opacity"] ?? 1),
        strokeOpacity: Number(style["stroke-opacity"] ?? 1),
        fontSize,
        fontFamily,
        fontWeight:
          weight === "bold" || Number(weight) >= 600 ? "bold" : "normal",
        textAlign:
          anchor === "middle" ? "center" : anchor === "end" ? "end" : "start",
        rotation: 0,
      });
      return;
    } else throw new Error(`Unsupported SVG element: ${tag}`);
    const style = elementStyle(node, inherited);
    const converted = commands.map((c): PathCommand => {
      if (c.command === "Z") return c;
      const end = transformPoint(matrix, c.x, c.y);
      if (c.command === "M" || c.command === "L")
        return { command: c.command, x: end.x, y: end.y };
      const a = transformPoint(matrix, c.x1, c.y1);
      if (c.command === "Q")
        return { command: "Q", x1: a.x, y1: a.y, x: end.x, y: end.y };
      const b = transformPoint(matrix, c.x2, c.y2);
      return {
        command: "C",
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        x: end.x,
        y: end.y,
      };
    });
    const stroke = style.stroke ?? "none",
      fill = style.fill ?? "#000000";
    const opacity = Number(style.opacity ?? 1),
      strokeWidth = Number(style["stroke-width"] ?? 1),
      fillOpacity = Number(style["fill-opacity"] ?? 1),
      strokeOpacity = Number(style["stroke-opacity"] ?? 1);
    if (
      !Number.isFinite(opacity) ||
      opacity < 0 ||
      opacity > 1 ||
      !Number.isFinite(fillOpacity) ||
      fillOpacity < 0 ||
      fillOpacity > 1 ||
      !Number.isFinite(strokeOpacity) ||
      strokeOpacity < 0 ||
      strokeOpacity > 1 ||
      !Number.isFinite(strokeWidth) ||
      strokeWidth < 0
    )
      throw new Error("Invalid SVG style value");
    totalCommands += converted.length;
    if (totalCommands > MAX_COMMANDS)
      throw new Error("SVG contains too much vector geometry");
    elements.push({
      id: createId(owner),
      type: "vectorPath",
      x: 0,
      y: 0,
      commands: converted,
      strokeColor:
        stroke === "none"
          ? undefined
          : stroke === "currentColor"
            ? "#000000"
            : stroke,
      fillColor:
        fill === "none"
          ? undefined
          : fill === "currentColor"
            ? "#000000"
            : fill,
      strokeWidth,
      opacity,
      fillOpacity,
      strokeOpacity,
      fillRule: style["fill-rule"] === "evenodd" ? "evenodd" : "nonzero",
      ...dashStyle(style["stroke-dasharray"]),
      lineCap: (style["stroke-linecap"] as CanvasLineCap) || "butt",
      lineJoin: (style["stroke-linejoin"] as CanvasLineJoin) || "miter",
    });
  };
  const rootMatrix = transformAttribute(
    root.getAttribute("transform"),
    viewMatrix,
  );
  const initial = elementStyle(root, { opacity: "1" });
  for (const child of root.children) walk(child, rootMatrix, initial);
  if (!elements.length) throw new Error("SVG has no supported vector elements");
  return { elements, warnings };
}

function pathData(commands: PathCommand[], dx = 0, dy = 0) {
  return commands
    .map((c) =>
      c.command === "Z"
        ? "Z"
        : c.command === "M" || c.command === "L"
          ? `${c.command}${c.x + dx} ${c.y + dy}`
          : c.command === "Q"
            ? `Q${c.x1 + dx} ${c.y1 + dy} ${c.x + dx} ${c.y + dy}`
            : `C${c.x1 + dx} ${c.y1 + dy} ${c.x2 + dx} ${c.y2 + dy} ${c.x + dx} ${c.y + dy}`,
    )
    .join(" ");
}
const esc = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
/** Exports editable vector elements; unsupported historical types are reported, never modified. */
export function exportSvg(
  elements: readonly CanvasElement[],
  options: {
    background?: string;
    padding?: number;
    /** What it is shown on, when it has no background of its own. */
    light?: boolean;
    /** An `@font-face` rule, so that the file brings its font along. */
    fontFace?: string;
  } = {},
): string {
  // Strokes left by the removed pixel eraser have no SVG equivalent.
  const visible = elements.filter((e) => e.type !== "eraser");
  const bounds = unionBounds(visible.map(boundsOf)) ?? {
    minX: 0,
    minY: 0,
    maxX: 1,
    maxY: 1,
  };
  const shown =
    (options.light ?? (options.background && isLight(options.background)))
      ? visible.map(onLightBackground)
      : visible;
  const padding = options.padding ?? 16;
  const x = bounds.minX - padding;
  const y = bounds.minY - padding;
  const width = bounds.maxX - bounds.minX + padding * 2;
  const height = bounds.maxY - bounds.minY + padding * 2;
  const background = options.background
    ? `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${esc(options.background)}"/>`
    : "";
  const fontFace =
    options.fontFace && usesDefaultFont(shown)
      ? `<defs><style>${options.fontFace}</style></defs>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}">${fontFace}${background}${shown.map(elementToSvg).join("")}</svg>`;
}

export function elementToSvg(e: CanvasElement): string {
  const attributes: string[] = [];
  if (e.rotation) {
    const center = centerOf(geometryBoundsOf(e));
    attributes.push(
      `transform="rotate(${(e.rotation * 180) / Math.PI} ${center.x} ${center.y})"`,
    );
  }
  if ((e.opacity ?? 1) !== 1) attributes.push(`opacity="${e.opacity}"`);
  if (e.type === "text") {
    const { lines, fontSize, lineHeight } = measureText(e);
    const anchor =
      e.textAlign === "center"
        ? "middle"
        : e.textAlign === "end" || e.textAlign === "right"
          ? "end"
          : "start";
    attributes.push(
      `font-size="${fontSize}"`,
      `font-family="${esc(fontFamilyOf(e))}"`,
      `font-weight="${esc(e.fontWeight ?? "normal")}"`,
      `text-anchor="${anchor}"`,
      `fill="${esc(e.fillColor ?? e.strokeColor ?? "#fff")}"`,
      `fill-opacity="${e.fillOpacity ?? 1}"`,
    );
    if (e.fillColor && e.strokeColor)
      attributes.push(
        `stroke="${esc(e.strokeColor)}"`,
        `stroke-width="${e.strokeWidth ?? 1}"`,
        `stroke-opacity="${e.strokeOpacity ?? 1}"`,
      );
    // One <text> per line keeps the file importable here again.
    return lines
      .map((line, index) =>
        line
          ? `<text x="${e.x}" y="${e.y + index * lineHeight}" ${attributes.join(" ")}>${esc(line)}</text>`
          : "",
      )
      .join("");
  }
  if (e.type === "image")
    return e.src
      ? `<image x="${e.x}" y="${e.y}" width="${e.width}" height="${e.height}" href="${esc(e.src)}" preserveAspectRatio="none" ${attributes.join(" ")}/>`
      : "";
  if (e.type === "freehand")
    return `<path d="${freehandPathData(e.points, e.strokeWidth ?? 1)}" fill="${esc(e.strokeColor ?? "#fff")}" ${attributes.join(" ")}/>`;
  let d = "";
  let extra = "";
  if (e.type === "mathematical") d = pathData(mathematicalAsPath(e).commands);
  else if (e.type === "vectorPath") d = pathData(e.commands, e.x, e.y);
  else if (e.type === "rectangle")
    d = `M${e.x} ${e.y}h${e.width}v${e.height}h${-e.width}Z`;
  else if (e.type === "circle")
    d = `M${e.x + e.radiusX} ${e.y} A${e.radiusX} ${e.radiusY} 0 1 1 ${e.x - e.radiusX} ${e.y} A${e.radiusX} ${e.radiusY} 0 1 1 ${e.x + e.radiusX} ${e.y}Z`;
  else if (e.type === "line") d = lineData(e, { x: e.x2, y: e.y2 });
  else if (e.type === "arrow") {
    const { base, left, right } = arrowHead(e);
    d = lineData(e, base);
    extra = `<path d="M${e.x2} ${e.y2}L${left.x} ${left.y}L${right.x} ${right.y}Z" fill="${esc(e.strokeColor ?? "#fff")}" ${attributes.join(" ")}/>`;
  } else if (e.type === "triangle")
    d = `M${e.x1} ${e.y1}L${e.x2} ${e.y2}L${e.x3} ${e.y3}Z`;
  else if (e.type === "polygon" || e.type === "polyline")
    d =
      e.points
        .map((p, i) => `${i ? "L" : "M"}${p.x + e.x} ${p.y + e.y}`)
        .join(" ") + (e.type === "polygon" ? "Z" : "");
  else return "";
  const width = e.strokeWidth ?? 1;
  if (e.strokeStyle === "dashed")
    attributes.push(`stroke-dasharray="${width * 3 + 4} ${width * 2 + 4}"`);
  else if (e.strokeStyle === "dotted")
    attributes.push(`stroke-dasharray="0.01 ${width * 2 + 2}"`);
  const fill =
    e.type === "line" || e.type === "arrow" ? undefined : e.fillColor;
  return `<path d="${d}" fill="${esc(fill ?? "none")}" stroke="${esc(e.strokeColor ?? "none")}" stroke-width="${width}" fill-opacity="${e.fillOpacity ?? 1}" stroke-opacity="${e.strokeOpacity ?? 1}" fill-rule="${e.fillRule ?? "nonzero"}" stroke-linecap="${e.lineCap ?? "round"}" stroke-linejoin="${e.lineJoin ?? "round"}" ${attributes.join(" ")}/>${extra}`;
}

/** A line up to a given end, which for arrows is inside the head. */
function lineData(e: Line, end: { x: number; y: number }) {
  const control = controlOf(e);
  return `M${e.x1} ${e.y1}${control ? `Q${control.x} ${control.y} ` : "L"}${end.x} ${end.y}`;
}
