import { Drawing } from "../landing/Drawing";
import { Hand } from "../landing/drawings";

/** Someone else's cursor. It drifts a little, as if they were drawing. */
function Mate({
  x,
  y,
  name,
  width,
  delay,
}: {
  x: number;
  y: number;
  name: string;
  width: number;
  delay: number;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="landing-visitor">
        <g
          stroke="none"
          fill="currentColor"
          className="auth-drift"
          style={{ animationDelay: `${delay}s` }}
        >
          <path d="M0 0 36 14 20 20 14 36Z" />
          <path d={`M20 34h${width}v27h-${width}z`} />
          <text
            x={20 + width / 2}
            y={53}
            textAnchor="middle"
            fontSize="16"
            fontWeight="700"
            fill="var(--paper)"
          >
            {name}
          </text>
        </g>
      </g>
    </g>
  );
}

const steps = [
  { x: 1009, y: 120, name: "Sketch it" },
  { x: 1235, y: 120, name: "Send it" },
  { x: 1235, y: 262, name: "Build it" },
];

/*
 * The desktop canvas is drawn as on a 1440 by 900 screen, in two halves. Each
 * half stays beside the form and shrinks with the room there is, so the
 * drawings never slide under it, and never make the page scroll.
 */
const half =
  "pointer-events-none absolute top-1/2 aspect-480/900 w-[min(480px,calc(50vw-240px),53.3svh)] -translate-y-1/2 max-md:hidden";

export function AuthScene({ note }: { note: string }) {
  return (
    <>
      <Drawing
        viewBox="0 0 480 900"
        label="A note pointing at the form, and a mind map"
        className={`${half} right-[calc(50%+240px)]`}
      >
        <g className="landing-note">
          <path d="M96 150h190v180H96z" fill="var(--mark)" stroke="none" />
        </g>
        <Hand key={note} x={117} y={201} size={36} onMark>
          {note}
        </Hand>
        <path pathLength={1} d="M304 262Q385 262 449 321M420 318l29 3-3-29" />

        <path
          pathLength={1}
          d="m149 607 44 31m157-34-48 34M151 712l45-34m104 0 48 31"
        />
        <ellipse pathLength={1} cx="118" cy="594" rx="34" ry="20" />
        <ellipse pathLength={1} cx="380" cy="591" rx="34" ry="20" />
        <ellipse pathLength={1} cx="120" cy="722" rx="34" ry="20" />
        <ellipse pathLength={1} cx="378" cy="719" rx="34" ry="20" />
        <ellipse
          pathLength={1}
          cx="248"
          cy="657"
          rx="65"
          ry="34"
          fill="var(--mark)"
        />
        <Hand x={248} y={667} size={29} center onMark>
          Big idea
        </Hand>

        <Mate x={340} y={689} name="Meera" width={69} delay={-2} />
      </Drawing>
      <Drawing
        viewBox="960 0 480 900"
        label="A flow chart and a rocket"
        className={`${half} left-[calc(50%+240px)]`}
      >
        {steps.map(({ x, y, name }) => (
          <g key={name}>
            <path pathLength={1} d={`M${x} ${y}h141v66h-141z`} />
            <Hand x={x + 70} y={y + 43} size={30} center>
              {name}
            </Hand>
          </g>
        ))}
        <path
          pathLength={1}
          d="M1153 153h76m-15-12 15 12-15 12M1305 190v66m-11-15 11 15 12-15"
        />

        <path
          pathLength={1}
          d="M1185 480c-39 39-56 82-56 144l12 88h88l12-88c0-62-17-105-56-144ZM1129 632l-48 52v60l58-40M1241 632l48 52v60l-58-40"
        />
        <circle pathLength={1} cx="1185" cy="588" r="24" />
        <path
          pathLength={1}
          d="M1165 728h41c0 26-14 40-21 60-7-20-20-34-20-60Z"
          fill="var(--mark)"
        />
        <path
          pathLength={1}
          d="M1185 846c90 5 167-76 167-162 0-48-20-90-52-122"
          strokeWidth="6"
        />

        <Mate x={1129} y={300} name="Zoya" width={57} delay={0} />
        <Mate x={1295} y={560} name="Arjun" width={61} delay={-4} />
      </Drawing>
    </>
  );
}

/** The part of the canvas for phones, if the form leaves room for it. */
export function AuthPhoneScene({ note }: { note: string }) {
  return (
    <div className="auth-phone-scene md:hidden">
      <Drawing
        viewBox="0 70 390 197"
        label="A note pointing at the form, and a rocket"
        className="size-full"
      >
        <g className="landing-note">
          <path d="M20 86h126v116H20z" fill="var(--mark)" stroke="none" />
        </g>
        <Hand key={note} x={34} y={122} size={27} onMark>
          {note}
        </Hand>
        <path
          pathLength={1}
          d="M156 156c28 7 40 33 43 63M186 207l13 13 10-15"
          strokeWidth="3"
        />
        <g strokeWidth="3">
          <path
            pathLength={1}
            d="M261 81c-18 19-26 39-26 69l6 38h41l6-38c0-30-9-50-27-69ZM236 150l-22 25v27l27-19M287 150l22 25v27l-27-19"
          />
          <circle pathLength={1} cx="261" cy="131" r="11" />
          <path
            pathLength={1}
            d="M252 195h18c0 12-6 17-9 27-3-10-9-15-9-27Z"
            fill="var(--mark)"
          />
        </g>
        <path pathLength={1} d="M270 238c39-2 63-29 63-69v-8" />
        <g className="landing-visitor">
          <g stroke="none" fill="currentColor" className="auth-drift">
            <path d="M318 116l26 10-12 4-5 12ZM310 138h61v27h-61z" />
            <text
              x="340.5"
              y="157"
              textAnchor="middle"
              fontSize="16"
              fontWeight="700"
              fill="var(--paper)"
            >
              Arjun
            </text>
          </g>
        </g>
      </Drawing>
    </div>
  );
}
