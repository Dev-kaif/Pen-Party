import type { MathDefinition, SimulationConfig } from "./index.js";

export type Preset = {
  name: string;
  definition: MathDefinition;
  /** What a simulation leaves out. */
  note?: string;
};

/** Rounded, as people see these numbers in the panel. */
const round = (value: number) => Math.round(value * 1e5) / 1e5;
const TURN = round(2 * Math.PI);
const turns = (count: number): [number, number] => [
  0,
  round(count * 2 * Math.PI),
];

type Options = {
  domain?: [number, number];
  variables?: Record<string, number>;
  samples?: number;
  /** Pixels per unit, so that large and small curves come out alike. */
  scale?: number;
};

const plot =
  (mode: MathDefinition["mode"], range: [number, number]) =>
  (
    name: string,
    expressions: string[],
    { domain = range, variables = {}, samples = 1200, scale }: Options = {},
  ): Preset => ({
    name,
    definition: {
      schemaVersion: 1,
      mode,
      expressions,
      variables,
      domain,
      settings: { samples, ...(scale ? { scale } : {}) },
    },
  });
const graph = plot("cartesian", [-10, 10]);
const polar = plot("polar", turns(1));
const path = plot("parametric", turns(1));

const moving = (
  { name, definition }: Preset,
  animation: Partial<SimulationConfig>,
  note?: string,
): Preset => ({
  name,
  note,
  definition: {
    ...definition,
    animation: { name, duration: TURN, loop: true, speed: 1, ...animation },
    settings: { scale: 30, ...definition.settings },
  },
});

/** Curves to start from, in the order in which they are shown. */
export const PRESETS: ReadonlyArray<{ title: string; presets: Preset[] }> = [
  {
    title: "Flowers and creatures",
    presets: [
      polar("Dahlia", ["a*cos(7*theta/4)"], {
        variables: { a: 4 },
        domain: turns(4),
        samples: 2400,
      }),
      path(
        "Butterfly",
        [
          "sin(t)*(exp(cos(t))-2*cos(4*t)-sin(t/12)^5)",
          "cos(t)*(exp(cos(t))-2*cos(4*t)-sin(t/12)^5)",
        ],
        { domain: turns(6), samples: 4000, scale: 42 },
      ),
      polar(
        "Marigold",
        [
          "5*(1+sin(11*theta/5))-4*sin(17*theta/3)^4*sin(2*cos(3*theta)-28*theta)^8",
        ],
        { domain: turns(10.5), samples: 4000, scale: 16 },
      ),
      polar(
        "Lotus",
        // Petals that grow with every turn.
        ["(0.5+theta/14)*(1+a*abs(sin(3.5*theta)))"],
        { variables: { a: 0.6 }, domain: turns(6), samples: 3000, scale: 28 },
      ),
      path(
        "Peacock",
        ["(3+1.6*cos(23*t))*cos(t)", "(3+1.6*cos(23*t))*sin(t)+1.2*sin(23*t)"],
        { samples: 3000 },
      ),
      path(
        "Woven heart",
        [
          "4*sin(t)^3+0.55*cos(70*t)",
          "3.25*cos(t)-1.25*cos(2*t)-0.5*cos(3*t)-0.25*cos(4*t)+0.55*sin(70*t)",
        ],
        { samples: 4000 },
      ),
    ],
  },
  {
    title: "Spirograph",
    presets: [
      path(
        "Spirograph",
        ["6.2*cos(t)+d*cos(31*t/19)", "6.2*sin(t)-d*sin(31*t/19)"],
        { variables: { d: 5 }, domain: turns(19), samples: 4000, scale: 14 },
      ),
      path(
        "Maurer rose",
        [
          "4*sin(n*t*d*pi/180)*cos(t*d*pi/180)",
          "4*sin(n*t*d*pi/180)*sin(t*d*pi/180)",
        ],
        // Exactly one line per degree: the corners make the pattern.
        { variables: { n: 6, d: 71 }, domain: [0, 360], samples: 360 },
      ),
      path(
        "Dance of Venus",
        ["2.3*cos(8*t)+1.66*cos(13*t)", "2.3*sin(8*t)+1.66*sin(13*t)"],
        { samples: 2400 },
      ),
      path(
        "Harmonograph",
        [
          "2*exp(-0.008*t)*(sin(2.01*t)+sin(3*t+1.5))",
          "2*exp(-0.008*t)*(sin(3*t)+sin(2*t+0.4))",
        ],
        { domain: [0, 190], samples: 4000 },
      ),
      polar("Guilloche", ["3+sin(34*theta/5)*cos(theta/5)"], {
        domain: turns(5),
        samples: 3600,
      }),
      path(
        "Maurer star",
        [
          "4*sin(n*t*d*pi/180)*cos(t*d*pi/180)",
          "4*sin(n*t*d*pi/180)*sin(t*d*pi/180)",
        ],
        { variables: { n: 5, d: 97 }, domain: [0, 360], samples: 360 },
      ),
    ],
  },
  {
    title: "Knots, shells and space",
    presets: [
      path(
        "Torus",
        [
          "(3+1.3*cos(48*t))*cos(t)",
          "0.5*(3+1.3*cos(48*t))*sin(t)+1.1*sin(48*t)",
        ],
        { samples: 4000 },
      ),
      path(
        "Sphere",
        ["4*sin(t/40)*cos(t)", "3.6*cos(t/40)+1.6*sin(t/40)*sin(t)"],
        { domain: turns(20), samples: 4000 },
      ),
      path(
        "Torus knot",
        ["(2.6+1.3*cos(7*t))*cos(3*t)", "(2.6+1.3*cos(7*t))*sin(3*t)"],
        { samples: 2000 },
      ),
      polar("Nautilus", ["0.12*exp(0.18*theta)*(1+0.1*abs(sin(5*theta)))"], {
        domain: turns(3.25),
        samples: 2400,
        scale: 24,
      }),
      path(
        "Sunflower",
        // Each step turns by the golden angle, as the seeds of a sunflower do.
        ["0.26*sqrt(t)*cos(2.39996*t)", "0.26*sqrt(t)*sin(2.39996*t)"],
        { domain: [0, 240], samples: 240 },
      ),
      path(
        "Galaxy",
        // Ellipses that grow and turn a little each time leave two arms.
        [
          "0.035*t*(cos(t)*cos(t/16)-0.6*sin(t)*sin(t/16))",
          "0.035*t*(cos(t)*sin(t/16)+0.6*sin(t)*cos(t/16))",
        ],
        { domain: turns(20), samples: 4000 },
      ),
    ],
  },
  {
    title: "Waves",
    presets: [
      graph("Wave packet", ["3*exp(-x^2/12)*cos(k*x)"], {
        variables: { k: 6 },
        samples: 2000,
      }),
      graph(
        "Fractal wave",
        [
          "2*(cos(x)+cos(3*x)/2+cos(9*x)/4+cos(27*x)/8+cos(81*x)/16+cos(243*x)/32)",
        ],
        { domain: [-TURN, TURN], samples: 4000 },
      ),
      graph(
        "Heartbeat",
        [
          "0.5*exp(-9*(sin(x/2)-0.8)^2)+4*exp(-500*sin(x/2)^2)-exp(-400*(sin(x/2)-0.14)^2)",
        ],
        { domain: [-TURN, round(3 * TURN)], samples: 3000, scale: 20 },
      ),
    ],
  },
  {
    title: "Moving",
    presets: [
      moving(
        polar("Blooming rose", ["(3+sin(time))*cos(7*theta/4-time/4)"], {
          domain: turns(4),
          samples: 1600,
        }),
        { dynamicGeometry: true },
      ),
      moving(
        path(
          "Turning torus",
          [
            "(3+1.3*cos(40*t+time))*cos(t)",
            "0.5*(3+1.3*cos(40*t+time))*sin(t)+1.1*sin(40*t+time)",
          ],
          { samples: 1600 },
        ),
        { dynamicGeometry: true },
      ),
      moving(
        path("Beating wings", [
          "2*sin(t)*(exp(cos(t))-2*cos(4*t))*(0.65+0.35*cos(2*time))",
          "1.5*cos(t)*(exp(cos(t))-2*cos(4*t))",
        ]),
        { dynamicGeometry: true },
      ),
      moving(path("Changing Lissajous", ["4*sin(5*t+time)", "4*sin(6*t)"]), {
        dynamicGeometry: true,
      }),
      moving(
        path("Planet and moon", [
          "4*cos(t)+0.8*cos(12*t)",
          "3*sin(t)+0.8*sin(12*t)",
        ]),
        {
          duration: round(2 * TURN),
          positionExpressions: [
            "4*cos(time/2)+0.8*cos(6*time)",
            "3*sin(time/2)+0.8*sin(6*time)",
          ],
          trailSeconds: 3,
        },
        "Two steady circular motions added up, without real gravity.",
      ),
      moving(
        path("Fourier epicycles", [
          "2*cos(t)+cos(6*t)+0.5*cos(8*t)",
          "2*sin(t)-sin(6*t)+0.5*sin(8*t)",
        ]),
        {
          positionExpressions: [
            "2*cos(time)+cos(6*time)+0.5*cos(8*time)",
            "2*sin(time)-sin(6*time)+0.5*sin(8*time)",
          ],
          epicycles: [
            { radius: 2, frequency: 1 },
            { radius: 1, frequency: -6 },
            { radius: 0.5, frequency: 8 },
          ],
        },
        "Three turning circles added up.",
      ),
    ],
  },
];
