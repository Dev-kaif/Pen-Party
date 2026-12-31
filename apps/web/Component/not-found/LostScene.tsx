import { Drawing } from "../landing/Drawing";
import { Hand } from "../landing/drawings";

const FOUR = "M262 62C242 120 216 178 188 236c48-5 98-5 150-2";
const FOUR_LEG = "M296 158c-3 60-3 118 1 178";

/** A 404 by hand, with a zero that is as lost as the visitor. */
function Digits() {
  return (
    <>
      <g strokeWidth="16">
        <path pathLength={1} d={FOUR} />
        <path pathLength={1} d={FOUR_LEG} />
      </g>
      <ellipse
        pathLength={1}
        cx="500"
        cy="200"
        rx="94"
        ry="138"
        strokeWidth="16"
        fill="var(--mark)"
      />
      <g stroke="var(--on-mark)" strokeWidth="9">
        <path pathLength={1} d="m455 160 22 22m0-22-22 22" />
        <path pathLength={1} d="m523 160 22 22m0-22-22 22" />
        <path pathLength={1} d="M462 252c12-20 26-20 38-4s26 14 38-6" />
      </g>
      <g strokeWidth="16" transform="translate(476 0)">
        <path pathLength={1} d={FOUR} />
        <path pathLength={1} d={FOUR_LEG} />
      </g>
    </>
  );
}

export function LostScene() {
  return (
    <>
      <Drawing
        viewBox="0 -30 1000 390"
        label="404, drawn by hand"
        step={110}
        className="w-full max-w-215 max-md:hidden"
      >
        <Digits />
        <Hand x={838} y={48} size={34}>
          {"it was here\na minute ago"}
        </Hand>
        <path
          pathLength={1}
          d="M826 30C760-14 664-14 592 52M598 20l-7 33 33-4"
        />
      </Drawing>
      <Drawing
        viewBox="170 40 660 320"
        label="404, drawn by hand"
        step={110}
        className="w-full max-w-97.5 md:hidden"
      >
        <Digits />
      </Drawing>
    </>
  );
}
