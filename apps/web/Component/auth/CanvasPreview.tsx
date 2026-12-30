/** A small canvas next to the login form, showing what SketchWiz is for. */
export function CanvasPreview() {
  return (
    <div
      aria-hidden
      className="relative h-full overflow-hidden border-l border-white/5 bg-[#0d0d12] bg-[radial-gradient(rgb(255_255_255/0.13)_1px,transparent_1px)] bg-size-[24px_24px]"
    >
      <svg
        viewBox="0 0 600 640"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="absolute inset-0 m-auto h-full max-h-[640px] w-full max-w-[600px] font-sans"
      >
        {/* A diagram */}
        <g stroke="#f4f4f7" strokeWidth="2.5">
          <rect x="70" y="90" width="130" height="64" rx="10" />
          <path d="M200 122h84m-10-7 11 7-11 7" />
        </g>
        <path
          d="m355 74 66 48-66 48-66-48z"
          stroke="#a5b4fc"
          strokeWidth="2.5"
          fill="#6366f1"
          fillOpacity="0.14"
        />
        <g stroke="#f4f4f7" strokeWidth="2.5">
          <path d="M355 170v58m-7-10 7 11 7-11" />
          <rect x="290" y="232" width="130" height="64" rx="10" />
        </g>
        <g fill="#e4e4e7" fontSize="17" textAnchor="middle">
          <text x="135" y="128">
            Idea
          </text>
          <text x="355" y="128">
            Works?
          </text>
          <text x="355" y="270">
            Share it
          </text>
        </g>

        {/* A plot */}
        <g stroke="#52525b" strokeWidth="1.5">
          <path d="M80 470h250M205 370v200" />
        </g>
        <path
          d="M80 470c21-88 42-88 62.5 0s42 88 62.5 0 42-88 62.5 0 42 88 62.5 0"
          stroke="#34d399"
          strokeWidth="3"
          pathLength="1"
          className="auth-draw"
        />
        <text x="84" y="362" fill="#6ee7b7" fontSize="17">
          y = sin(x)
        </text>

        {/* A note with its answer */}
        <g fontSize="22" fill="#f4f4f7">
          <text x="400" y="420">
            3x + 6 = 21
          </text>
          <text x="400" y="456" fill="#fbbf24">
            x = 5
          </text>
        </g>
        <path d="M398 470c20 6 44 6 66-1" stroke="#fbbf24" strokeWidth="2.5" />

        {/* People */}
        <Cursor x={434} y={300} color="#f472b6" name="Maya" />
        <Cursor x={336} y={486} color="#38bdf8" name="Leo" />
      </svg>
    </div>
  );
}

function Cursor({
  x,
  y,
  color,
  name,
}: {
  x: number;
  y: number;
  color: string;
  name: string;
}) {
  const width = name.length * 8 + 18;
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="m0 0 5 17 4-7 7-3z" fill={color} />
      <rect x="13" y="16" width={width} height="22" rx="7" fill={color} />
      <text
        x={13 + width / 2}
        y="31"
        fontSize="12.5"
        fontWeight="600"
        fill="#0d0d12"
        textAnchor="middle"
      >
        {name}
      </text>
    </g>
  );
}
