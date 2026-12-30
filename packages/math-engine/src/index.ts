export type PlotMode = "cartesian" | "polar" | "parametric" | "implicit";
export type SimulationConfig = {
  name?: string;
  duration: number;
  loop: boolean;
  speed: number;
  dynamicGeometry?: boolean;
  positionExpressions?: [string, string];
  trailSeconds?: number;
  epicycles?: Array<{ radius: number; frequency: number }>;
};
export type MathDefinition = {
  schemaVersion: 1;
  mode: PlotMode;
  expressions: string[];
  variables: Record<string, number>;
  domain: [number, number];
  animation?: SimulationConfig;
  settings: {
    samples?: number;
    tolerance?: number;
    axes?: boolean;
    grid?: boolean;
    scale?: number;
  };
};
export type MathPoint = { x: number; y: number };
export type MathSegment = MathPoint[][];
type Node = { op: string; value?: number; name?: string; args?: Node[] };
const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  atan2: Math.atan2,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  abs: Math.abs,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  sign: Math.sign,
};
const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};
const compiledCache = new Map<
  string,
  (variables?: Record<string, number>) => number
>();

function tokenize(source: string): string[] {
  if (source.length > 256) throw new Error("Expression exceeds 256 characters");
  const tokens =
    source.match(
      /(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|[()+\-*/^,]/gi,
    ) ?? [];
  if (tokens.join("").replace(/\s/g, "") !== source.replace(/\s/g, ""))
    throw new Error("Expression contains unsupported syntax");
  if (tokens.length > 128) throw new Error("Expression is too complex");
  return tokens;
}

export function compileExpression(
  source: string,
): (variables?: Record<string, number>) => number {
  const cached = compiledCache.get(source);
  if (cached) {
    compiledCache.delete(source);
    compiledCache.set(source, cached);
    return cached;
  }
  const tokens = tokenize(source);
  let index = 0;
  const peek = () => tokens[index];
  const take = () => tokens[index++];
  function primary(): Node {
    const token = take();
    if (!token) throw new Error("Expected a value");
    if (token === "+" || token === "-")
      return { op: token === "+" ? "pos" : "neg", args: [expression(3)] };
    if (token === "(") {
      const node = expression(0);
      if (take() !== ")") throw new Error("Expected closing parenthesis");
      return node;
    }
    if (/^(?:\d|\.)/.test(token)) return { op: "number", value: Number(token) };
    const name = token.toLowerCase();
    if (peek() === "(") {
      if (!Object.hasOwn(FUNCTIONS, name))
        throw new Error(`Unsupported function: ${name}`);
      take();
      const args: Node[] = [];
      if (peek() !== ")") {
        do {
          args.push(expression(0));
          if (peek() !== ",") break;
          take();
        } while (true);
      }
      if (take() !== ")") throw new Error("Expected closing parenthesis");
      const arity =
        name === "min" || name === "max"
          ? args.length >= 1
          : name === "atan2" || name === "pow"
            ? args.length === 2
            : args.length === 1;
      if (name === "sign" ? args.length !== 1 : !arity)
        throw new Error(`Invalid argument count for ${name}`);
      return { op: "call", name, args };
    }
    if (
      !Object.hasOwn(CONSTANTS, name) &&
      name !== "theta" &&
      name !== "time" &&
      !/^[a-z]$/.test(name) &&
      !/^_[a-z0-9_]+$/.test(name)
    )
      throw new Error(`Unsupported variable: ${name}`);
    return { op: "variable", name };
  }
  const precedence: Record<string, number> = {
    "+": 1,
    "-": 1,
    "*": 2,
    "/": 2,
    "^": 3,
  };
  function expression(min: number): Node {
    let left = primary();
    while (peek() && (precedence[peek()!] ?? -1) >= min) {
      const op = take()!;
      const p = precedence[op]!;
      const right = expression(p + (op === "^" ? 0 : 1));
      left = { op, args: [left, right] };
    }
    return left;
  }
  const ast = expression(1);
  if (index !== tokens.length) throw new Error("Unexpected expression input");
  let budget = 0;
  const evaluate = (node: Node, vars: Record<string, number>): number => {
    if (++budget > 256) throw new Error("Evaluation cost limit exceeded");
    if (node.op === "number") return node.value!;
    if (node.op === "variable") {
      const name = node.name!;
      if (Object.hasOwn(CONSTANTS, name)) return CONSTANTS[name]!;
      if (!(name in vars) || !Number.isFinite(vars[name]))
        throw new Error(`No finite value for ${name}`);
      return vars[name]!;
    }
    const values = node.args!.map((arg) => evaluate(arg, vars));
    if (node.op === "call") return FUNCTIONS[node.name!]!(...values);
    if (node.op === "+") return values[0]! + values[1]!;
    if (node.op === "-") return values[0]! - values[1]!;
    if (node.op === "pos") return values[0]!;
    if (node.op === "neg") return -values[0]!;
    if (node.op === "*") return values[0]! * values[1]!;
    if (node.op === "/") return values[0]! / values[1]!;
    return values[0]! ** values[1]!;
  };
  const compiled = (variables: Record<string, number> = {}) => {
    budget = 0;
    return evaluate(ast, variables);
  };
  compiledCache.set(source, compiled);
  if (compiledCache.size > 128)
    compiledCache.delete(compiledCache.keys().next().value!);
  return compiled;
}

function sample1D(
  fn: (t: number) => MathPoint,
  domain: [number, number],
  samples: number,
): MathSegment {
  const paths: MathSegment = [];
  let segment: MathPoint[] = [];
  const steps = Math.max(32, Math.min(4000, Math.floor(samples)));
  for (let i = 0; i <= steps; i++) {
    const t = domain[0] + ((domain[1] - domain[0]) * i) / steps;
    let p: MathPoint;
    try {
      p = fn(t);
    } catch {
      p = { x: NaN, y: NaN };
    }
    if (
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      Math.abs(p.x) > 1e7 ||
      Math.abs(p.y) > 1e7
    ) {
      if (segment.length > 1) paths.push(segment);
      segment = [];
      continue;
    }
    if (segment.length) {
      const previous = segment[segment.length - 1]!;
      if (Math.hypot(previous.x - p.x, previous.y - p.y) > 1000) {
        if (segment.length > 1) paths.push(segment);
        segment = [];
      }
    }
    segment.push(p);
  }
  if (segment.length > 1) paths.push(segment);
  if (paths.reduce((n, p) => n + p.length, 0) > 20_000)
    throw new Error("Generated geometry exceeds the point limit");
  return paths;
}

/**
 * An implicit curve is found cell by cell, as tiny unordered lines. This links
 * the ones that meet into continuous curves, so they can be drawn in one go.
 */
function joinFragments(fragments: MathSegment, tolerance: number): MathSegment {
  const cellOf = (value: number) => Math.round(value / tolerance);
  type End = { fragment: number; point: MathPoint; other: MathPoint };
  const ends = new Map<string, End[]>();
  fragments.forEach(([a, b], fragment) => {
    for (const [point, other] of [
      [a!, b!],
      [b!, a!],
    ] as const) {
      const key = `${cellOf(point.x)},${cellOf(point.y)}`;
      const list = ends.get(key);
      if (list) list.push({ fragment, point, other });
      else ends.set(key, [{ fragment, point, other }]);
    }
  });
  const used = new Set<number>();
  // Rounding can put equal points in neighboring buckets.
  const nextFrom = (point: MathPoint) => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const end of ends.get(
          `${cellOf(point.x) + dx},${cellOf(point.y) + dy}`,
        ) ?? [])
          if (!used.has(end.fragment)) return end;
    return null;
  };
  const extend = (path: MathPoint[]) => {
    for (;;) {
      const end = nextFrom(path[path.length - 1]!);
      if (!end) return;
      used.add(end.fragment);
      path.push(end.other);
    }
  };
  const curves: MathSegment = [];
  fragments.forEach(([a, b], fragment) => {
    if (used.has(fragment)) return;
    used.add(fragment);
    const path = [a!, b!];
    extend(path);
    path.reverse();
    extend(path);
    curves.push(path);
  });
  const left = (path: MathPoint[]) =>
    path.reduce((min, point) => Math.min(min, point.x), Infinity);
  return curves
    .map((path) => ({ path, start: left(path) }))
    .sort((a, b) => a.start - b.start)
    .map(({ path }) => path);
}

export function sampleMath(def: MathDefinition, time = 0): MathSegment {
  const [lo, hi] = def.domain;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo || hi - lo > 1e6)
    throw new Error("Invalid plotting domain");
  if (def.animation) {
    const animation = def.animation;
    if (
      !Number.isFinite(animation.duration) ||
      animation.duration < 0.01 ||
      animation.duration > 3600 ||
      !Number.isFinite(animation.speed) ||
      animation.speed < 0.01 ||
      animation.speed > 16
    )
      throw new Error("Invalid simulation playback settings");
    if (animation.positionExpressions) simulationPosition(def, time);
    if (
      animation.epicycles &&
      (animation.epicycles.length > 16 ||
        animation.epicycles.some(
          (term) =>
            !Number.isFinite(term.radius) ||
            !Number.isFinite(term.frequency) ||
            Math.abs(term.radius) > 1000 ||
            Math.abs(term.frequency) > 100,
        ))
    )
      throw new Error("Invalid Fourier epicycle settings");
  }
  const samples = Math.min(4000, Math.max(32, def.settings.samples ?? 1000));
  const expr = def.expressions.map(compileExpression);
  if (!Number.isFinite(time)) throw new Error("Simulation time must be finite");
  const vars = { ...def.variables, time };
  if (def.mode === "cartesian" && expr.length === 1)
    return sample1D(
      (x) => ({ x, y: expr[0]!({ ...vars, x }) }),
      def.domain,
      samples,
    );
  if (def.mode === "polar" && expr.length === 1)
    return sample1D(
      (theta) => {
        const r = expr[0]!({ ...vars, theta });
        return { x: r * Math.cos(theta), y: r * Math.sin(theta) };
      },
      def.domain,
      samples,
    );
  if (def.mode === "parametric" && expr.length === 2)
    return sample1D(
      (t) => ({ x: expr[0]!({ ...vars, t }), y: expr[1]!({ ...vars, t }) }),
      def.domain,
      samples,
    );
  if (def.mode === "implicit" && expr.length === 1) {
    const extent = Math.min(100, Math.max(5, Math.abs(hi - lo) / 2));
    const resolution = Math.min(
      160,
      Math.max(24, Math.floor(Math.sqrt(samples))),
    );
    const value = (x: number, y: number) => expr[0]!({ ...vars, x, y });
    const paths: MathSegment = [];
    for (let iy = 0; iy < resolution; iy++)
      for (let ix = 0; ix < resolution; ix++) {
        const x = -extent + (2 * extent * ix) / resolution,
          y = -extent + (2 * extent * iy) / resolution,
          d = (2 * extent) / resolution;
        const corners = [
          [x, y],
          [x + d, y],
          [x + d, y + d],
          [x, y + d],
        ] as const;
        const vals = corners.map(([cx, cy]) => {
          try {
            return value(cx, cy);
          } catch {
            return NaN;
          }
        });
        const crossings: MathPoint[] = [];
        for (let k = 0; k < 4; k++) {
          const j = (k + 1) % 4,
            a = vals[k]!,
            b = vals[j]!;
          if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 === b < 0)
            continue;
          const t = a / (a - b);
          crossings.push({
            x: corners[k]![0] + (corners[j]![0] - corners[k]![0]) * t,
            y: corners[k]![1] + (corners[j]![1] - corners[k]![1]) * t,
          });
        }
        if (crossings.length >= 2) paths.push([crossings[0]!, crossings[1]!]);
      }
    return joinFragments(paths, ((2 * extent) / resolution) * 1e-3);
  }
  throw new Error(
    `Mode ${def.mode} requires ${def.mode === "parametric" ? "two" : "one"} expression(s)`,
  );
}

/** Deterministic animated point in plot-local mathematical coordinates. */
export function simulationPosition(
  def: MathDefinition,
  time: number,
): MathPoint | null {
  const expressions = def.animation?.positionExpressions;
  if (!expressions) return null;
  const variables = { ...def.variables, time };
  const point = {
    x: compileExpression(expressions[0])(variables),
    y: compileExpression(expressions[1])(variables),
  };
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
}

export function simulationTimeAt(
  elapsedSeconds: number,
  animation: SimulationConfig,
): number {
  const duration = Math.max(0.01, Math.min(3600, animation.duration));
  const time = Math.max(
    0,
    elapsedSeconds * Math.max(0.01, Math.min(16, animation.speed)),
  );
  return animation.loop ? time % duration : Math.min(duration, time);
}

function simulation(
  name: string,
  mode: PlotMode,
  expressions: string[],
  variables: Record<string, number>,
  domain: [number, number],
  animation: SimulationConfig,
  samples = 900,
): MathDefinition {
  return {
    schemaVersion: 1,
    mode,
    expressions,
    variables,
    domain,
    animation: { ...animation, name },
    settings: { samples, scale: 30 },
  };
}

export const SIMULATION_PRESETS: Record<string, MathDefinition> = {
  "Projectile motion": simulation(
    "Projectile motion",
    "parametric",
    ["v*cos(a)*t", "v*sin(a)*t-0.5*g*t^2"],
    { v: 8, a: 0.9, g: 9.8 },
    [0, 2],
    {
      duration: 2,
      loop: false,
      speed: 1,
      positionExpressions: ["v*cos(a)*time", "v*sin(a)*time-0.5*g*time^2"],
      trailSeconds: 2,
    },
    500,
  ),
  "Simple pendulum": simulation(
    "Simple pendulum",
    "parametric",
    ["sin(t)", "-cos(t)"],
    { a: 0.7, g: 9.81, l: 1 },
    [0, 6.283185307],
    {
      duration: 4,
      loop: true,
      speed: 1,
      positionExpressions: [
        "sin(a*cos(sqrt(g/l)*time))",
        "-cos(a*cos(sqrt(g/l)*time))",
      ],
    },
  ),
  "Spring oscillation": simulation(
    "Spring oscillation",
    "parametric",
    ["a*cos(t)", "0"],
    { a: 3, k: 4, m: 1 },
    [-3.2, 3.2],
    {
      duration: 6.283185307,
      loop: true,
      speed: 1,
      positionExpressions: ["a*cos(sqrt(k/m)*time)", "0"],
    },
  ),
  "Sine wave propagation": simulation(
    "Sine wave propagation",
    "cartesian",
    ["a*sin(k*x-w*time)"],
    { a: 1.5, k: 1.5, w: 2 },
    [-10, 10],
    { duration: 6.283185307, loop: true, speed: 1, dynamicGeometry: true },
    600,
  ),
  "Circular motion": simulation(
    "Circular motion",
    "parametric",
    ["cos(t)", "sin(t)"],
    {},
    [0, 6.283185307],
    {
      duration: 6.283185307,
      loop: true,
      speed: 1,
      positionExpressions: ["cos(time)", "sin(time)"],
    },
  ),
  "Orbital motion": simulation(
    "Orbital motion",
    "parametric",
    ["2*cos(t)", "2*sin(t)"],
    { a: 0.4 },
    [0, 6.283185307],
    {
      duration: 6.283185307,
      loop: true,
      speed: 1,
      positionExpressions: ["2*cos(time)", "2*sin(time)"],
    },
  ),
  "Lissajous animation": simulation(
    "Lissajous animation",
    "parametric",
    ["sin(3*t)", "sin(2*t)"],
    {},
    [0, 6.283185307],
    {
      duration: 6.283185307,
      loop: true,
      speed: 1,
      positionExpressions: ["sin(3*time)", "sin(2*time)"],
    },
  ),
  "Animated polar rose": simulation(
    "Animated polar rose",
    "polar",
    ["a*cos(5*theta-time)"],
    { a: 2 },
    [0, 6.283185307],
    { duration: 6.283185307, loop: true, speed: 1, dynamicGeometry: true },
  ),
  "Fourier epicycles": simulation(
    "Fourier epicycles",
    "parametric",
    ["cos(t)+0.5*cos(3*t)+0.25*cos(5*t)", "sin(t)-0.5*sin(3*t)+0.25*sin(5*t)"],
    {},
    [0, 6.283185307],
    {
      duration: 6.283185307,
      loop: true,
      speed: 1,
      positionExpressions: [
        "cos(time)+0.5*cos(3*time)+0.25*cos(5*time)",
        "sin(time)-0.5*sin(3*time)+0.25*sin(5*time)",
      ],
      epicycles: [
        { radius: 1, frequency: 1 },
        { radius: 0.5, frequency: -3 },
        { radius: 0.25, frequency: 5 },
      ],
    },
    1200,
  ),
};

export const SIMULATION_ASSUMPTIONS: Readonly<Record<string, string>> = {
  "Projectile motion":
    "Uniform gravity; no air resistance; the ground plane is not modeled.",
  "Simple pendulum":
    "Small-angle approximation with fixed length and no damping.",
  "Spring oscillation": "Ideal undamped Hooke spring with a fixed mass.",
  "Sine wave propagation":
    "One-dimensional sinusoidal wave with constant amplitude and speed.",
  "Circular motion": "Uniform angular speed on a fixed-radius circle.",
  "Orbital motion":
    "Circular orbit around a fixed center; gravitational perturbations are omitted.",
  "Lissajous animation":
    "Two sinusoidal axes with fixed frequencies and phases.",
  "Animated polar rose": "A polar rose with a uniformly rotating phase.",
  "Fourier epicycles":
    "A finite three-harmonic Fourier approximation; individual construction circles are not drawn.",
};

export const MATH_PRESETS: Record<string, MathDefinition> = {
  Sine: {
    schemaVersion: 1,
    mode: "cartesian",
    expressions: ["a*sin(x)"],
    variables: { a: 1 },
    domain: [-10, 10],
    settings: { samples: 1000 },
  },
  Cosine: {
    schemaVersion: 1,
    mode: "cartesian",
    expressions: ["a*cos(x)"],
    variables: { a: 1 },
    domain: [-10, 10],
    settings: { samples: 1000 },
  },
  Parabola: {
    schemaVersion: 1,
    mode: "cartesian",
    expressions: ["a*x^2"],
    variables: { a: 1 },
    domain: [-10, 10],
    settings: { samples: 800 },
  },
  Exponential: {
    schemaVersion: 1,
    mode: "cartesian",
    expressions: ["exp(x)"],
    variables: {},
    domain: [-5, 5],
    settings: { samples: 800 },
  },
  "Polar rose": {
    schemaVersion: 1,
    mode: "polar",
    expressions: ["a*cos(5*theta)"],
    variables: { a: 1 },
    domain: [0, 6.283185307],
    settings: { samples: 1200 },
  },
  Spiral: {
    schemaVersion: 1,
    mode: "polar",
    expressions: ["theta"],
    variables: {},
    domain: [0, 18.84955592],
    settings: { samples: 1200 },
  },
  Lissajous: {
    schemaVersion: 1,
    mode: "parametric",
    expressions: ["sin(3*t)", "sin(2*t)"],
    variables: {},
    domain: [0, 6.283185307],
    settings: { samples: 1200 },
  },
  Hypotrochoid: {
    schemaVersion: 1,
    mode: "parametric",
    expressions: ["4*cos(t)+2*cos(2*t)", "4*sin(t)-2*sin(2*t)"],
    variables: {},
    domain: [0, 6.283185307],
    settings: { samples: 1600 },
  },
  Epitrochoid: {
    schemaVersion: 1,
    mode: "parametric",
    expressions: ["5*cos(t)-2*cos(2.5*t)", "5*sin(t)-2*sin(2.5*t)"],
    variables: {},
    domain: [0, 25.13274123],
    settings: { samples: 1800 },
  },
  Heart: {
    schemaVersion: 1,
    mode: "parametric",
    expressions: ["16*sin(t)^3", "13*cos(t)-5*cos(2*t)-2*cos(3*t)-cos(4*t)"],
    variables: {},
    domain: [0, 6.283185307],
    settings: { samples: 1400 },
  },
  Superellipse: {
    schemaVersion: 1,
    mode: "parametric",
    expressions: [
      "4*sign(cos(t))*abs(cos(t))^(2/3)",
      "3*sign(sin(t))*abs(sin(t))^(2/3)",
    ],
    variables: {},
    domain: [0, 6.283185307],
    settings: { samples: 1200 },
  },
};
