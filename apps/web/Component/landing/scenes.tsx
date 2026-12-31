import { Cursor, Hand, Note, Rocket } from "./drawings";

/* Every scene is drawn on a 1290 by 654 canvas. */

function Plan() {
  return (
    <>
      <Hand x={54} y={79} size={42}>
        Launch plan
      </Hand>
      <Note x={130} y={192} turn={-3}>
        {"Who is\nit for?"}
      </Note>
      <Note x={301} y={201} turn={2}>
        {"Try it with\none class"}
      </Note>
      <Note x={209} y={369} turn={-1}>
        {"Ship by\nMarch"}
      </Note>
      <g transform="translate(225 547)" strokeWidth="3">
        <Rocket />
      </g>
      <rect pathLength={1} x="466" y="115" width="153" height="75" rx="10" />
      <rect pathLength={1} x="719" y="115" width="173" height="75" rx="10" />
      <rect pathLength={1} x="719" y="271" width="173" height="75" rx="10" />
      <path
        pathLength={1}
        d="M622 153h89m-16-13 16 13-16 13M805 195v68m-13-15 13 15 13-15"
      />
      <Hand x={542} y={163} size={23} center>
        Sign up
      </Hand>
      <Hand x={805} y={163} size={23} center>
        New canvas
      </Hand>
      <Hand x={805} y={319} size={23} center>
        Invite team
      </Hand>
      <g fill="var(--mark)">
        <path
          pathLength={1}
          d="M497 596v-68h41v68M563 596V481h41v115M631 596V425h41v171"
        />
      </g>
      <path pathLength={1} d="M466 388v208h238" />
      <rect pathLength={1} x="978" y="94" width="220" height="390" rx="20" />
      <path
        pathLength={1}
        d="M1004 125h167v116h-167zl167 116m0-116-167 116M1004 274h150M1004 303h111M1004 331h132"
      />
      <path pathLength={1} d="M1004 399h167v47h-167z" fill="var(--mark)" />
      <Hand x={847} y={540} size={34}>
        3 × 240 + 90
      </Hand>
      <path
        className="landing-wipe"
        d="M1021 499h126v59h-126z"
        fill="var(--mark)"
        stroke="none"
      />
      <Hand x={1038} y={542} size={38} onMark>
        = 810
      </Hand>
      <Cursor x={390} y={268} name="Meera" />
      <Cursor x={902} y={201} name="Kaif" width={71} />
      <Cursor x={678} y={440} name="Zoya" width={71} />
      <Cursor x={1131} y={348} name="Arjun" />
    </>
  );
}

function Brainstorm() {
  return (
    <>
      <Hand x={54} y={79} size={42}>
        School fair ideas
      </Hand>
      <path
        pathLength={1}
        d="M560 300C480 280 430 240 372 222M560 350C470 380 420 430 352 452M740 300C820 270 850 220 922 202M740 350C820 380 850 430 922 452M650 262V188"
      />
      <ellipse
        pathLength={1}
        cx="650"
        cy="325"
        rx="112"
        ry="62"
        fill="var(--stage)"
      />
      <Hand x={650} y={337} size={34} center>
        The fair
      </Hand>
      <Note x={292} y={215} turn={-3}>
        {"Bake\nsale"}
      </Note>
      <Note x={272} y={460} turn={2}>
        {"Student\nband"}
      </Note>
      <Note x={1002} y={200} turn={2}>
        {"Photo\nbooth"}
      </Note>
      <Note x={1002} y={455} turn={-2}>
        {"Science\nshow"}
      </Note>
      <Note x={650} y={110} turn={-1}>
        {"Paper\nrockets"}
      </Note>
      <g transform="translate(650 510)" strokeWidth="3">
        <Rocket />
      </g>
      <path
        pathLength={1}
        d="m130 180 8 18 20 2-15 13 5 20-18-11-18 11 5-20-15-13 20-2z"
      />
      <Hand x={1105} y={210} size={27}>
        + 4 votes
      </Hand>
      <Cursor x={385} y={520} name="Zoya" width={71} />
      <Cursor x={1090} y={510} name="Meera" />
      <Cursor x={770} y={120} name="Arjun" />
    </>
  );
}

function Design() {
  return (
    <>
      <Hand x={54} y={79} size={42}>
        Recipe app
      </Hand>
      {[120, 480, 840].map((x) => (
        <rect
          pathLength={1}
          key={x}
          x={x}
          y="130"
          width="220"
          height="440"
          rx="20"
        />
      ))}
      <path
        pathLength={1}
        d="M348 350h122m-16-13 16 13-16 13M708 350h122m-16-13 16 13-16 13"
      />
      {/* List */}
      <path pathLength={1} d="M146 166h168v44h-168z" />
      <circle pathLength={1} cx="166" cy="186" r="8" strokeWidth="3" />
      <path pathLength={1} d="m172 192 7 7" strokeWidth="3" />
      {[236, 326, 416].map((y, i) => (
        <g key={y}>
          <path
            pathLength={1}
            d={`M146 ${y}h64v64h-64z`}
            fill={i === 0 ? "var(--mark)" : undefined}
          />
          <path pathLength={1} d={`M228 ${y + 20}h84M228 ${y + 44}h52`} />
        </g>
      ))}
      {/* Recipe */}
      <path
        pathLength={1}
        d="M506 166h168v130h-168zl168 130m0-130-168 130M506 334h150M506 366h110M506 398h132"
      />
      <path pathLength={1} d="M506 478h168v48h-168z" fill="var(--mark)" />
      <Hand x={590} y={511} size={25} center onMark>
        Start cooking
      </Hand>
      {/* Timer */}
      <circle pathLength={1} cx="950" cy="270" r="72" />
      <path
        pathLength={1}
        d="M950 198a72 72 0 0 1 72 72h-72z"
        fill="var(--mark)"
      />
      <Hand x={950} y={398} size={40} center>
        12:00
      </Hand>
      <path pathLength={1} d="M866 478h168v48h-168z" />
      <Hand x={950} y={511} size={25} center>
        Pause
      </Hand>
      <Note x={1172} y={250} turn={3}>
        {"Bigger\nbuttons?"}
      </Note>
      <Cursor x={690} y={520} name="Arjun" />
      <Cursor x={1110} y={370} name="Kaif" width={71} />
      <Cursor x={330} y={240} name="Meera" />
    </>
  );
}

function Teach() {
  return (
    <>
      <Hand x={54} y={79} size={42}>
        How far does it fly?
      </Hand>
      <path pathLength={1} d="M100 150v420h650" />
      <path pathLength={1} d="m88 166 12-16 12 16M734 558l16 12-16 12" />
      {/* Starts at 60°, so it is as high as a real throw. */}
      <path
        pathLength={1}
        d="M100 570Q380 85 660 570"
        stroke="var(--mark)"
        strokeWidth="14"
      />
      <path pathLength={1} d="M100 570Q380 85 660 570" />
      <circle pathLength={1} cx="380" cy="327" r="13" fill="var(--mark)" />
      <path className="landing-fade" d="M380 354v204" strokeDasharray="2 14" />
      <path pathLength={1} d="m100 570 110-190m-3 23 3-23-19 12" />
      <Hand x={398} y={462} size={29}>
        height
      </Hand>
      <Hand x={340} y={614} size={29}>
        distance
      </Hand>
      <Hand x={158} y={552} size={27}>
        60°
      </Hand>
      <Hand x={820} y={170} size={33}>
        speed = 20 m/s
      </Hand>
      <Hand x={820} y={224} size={33}>
        angle = 60°
      </Hand>
      <Hand x={820} y={306} size={33}>
        How far?
      </Hand>
      <path
        className="landing-wipe"
        d="M820 336h190v62h-190z"
        fill="var(--mark)"
        stroke="none"
      />
      <Hand x={838} y={381} size={38} onMark>
        = 35.3 m
      </Hand>
      <Note x={1130} y={510} turn={-2}>
        {"Now try\n45°"}
      </Note>
      <Cursor x={560} y={330} name="Meera" />
      <Cursor x={1040} y={352} name="Arjun" />
      <Cursor x={890} y={500} name="Zoya" width={71} />
    </>
  );
}

export const scenes = [
  {
    id: "plan",
    name: "Plan",
    label: "A launch plan with notes, a flow, a chart and a phone screen",
    Scene: Plan,
  },
  {
    id: "brainstorm",
    name: "Brainstorm",
    label: "Notes around the idea of a school fair",
    Scene: Brainstorm,
  },
  {
    id: "design",
    name: "Design",
    label: "Three sketched screens of a recipe app",
    Scene: Design,
  },
  {
    id: "teach",
    name: "Teach",
    label: "The path of a thrown ball with a solved question",
    Scene: Teach,
  },
];
