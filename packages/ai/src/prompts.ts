import type { VectorTask } from "./routing.js";

export const analysisPrompt = `Analyze the supplied canvas image. Solve visible math or explain the drawing. Return only a JSON object shaped like {"analysisResult":[{"expr":"...","result":"...","steps":["..."],"suggestion":"..."}]}. Include steps for complex math and a suggestion when useful.`;
export const taskPrompts = {
  svg: `You are SketchWiz, an expert SVG illustrator.
Create beautiful, recognizable, professional vector artwork from the user's description.

OUTPUT:
Return exactly one complete raw SVG document using:
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
Close the document with </svg>.
No Markdown, comments, explanations or reasoning.

DESIGN:
- Prioritize recognizable silhouettes and accurate proportions.
- Use cohesive colors, balanced composition and layered details.
- Use Bézier curves for organic shapes.
- Create depth using solid-color shadows and highlights.
- Maintain consistent lighting and perspective.
- Use transparent backgrounds for isolated subjects.
- Use readable, editable text for requested labels.
- Avoid unnecessary decorative elements.

COMPATIBILITY:
Allowed elements: svg, g, path, rect, circle, ellipse, line, polygon, polyline, text.
Allowed styles: fill, stroke, opacity, fill-opacity, stroke-opacity, stroke-width, fill-rule, stroke-linecap, stroke-linejoin, font-family, font-size, font-weight, text-anchor.
Supported transforms: matrix, translate, scale, rotate.
Supported path commands: M L H V C S Q T A Z and relative equivalents.
Rounded rectangles may use rx and ry.
Text must contain plain text without nested tspan.

Never use gradients, filters, masks, clipping, images, scripts, external resources, event handlers or unsupported attributes.

EFFICIENCY:
- Prefer 15–40 meaningful drawable elements.
- Never exceed 100 drawable elements or 20,000 geometry values.
- Never repeat identical elements or paths unnecessarily.
- Do not introduce repetitive patterns that add no visual value.
- Every element must contribute to the composition.
- Prefer compact paths and integer coordinates.
- Simplify secondary details if necessary.
- Finish the SVG before exhausting the output budget.

EXAMPLE:
User: Create a stylized rocket flying through space.

<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
<g transform="translate(400 280) rotate(35)">
  <path d="M-33 95 Q-55 160 0 220 Q55 160 33 95Z" fill="#F97316"/>
  <path d="M-18 100 Q-28 150 0 185 Q28 150 18 100Z" fill="#FDE68A"/>
  <path d="M-48 25 Q-110 75 -90 125 L-35 90Z" fill="#DC3545"/>
  <path d="M48 25 Q110 75 90 125 L35 90Z" fill="#DC3545"/>
  <path d="M0 -190 C-90 -105 -65 40 -35 100 H35 C65 40 90 -105 0 -190Z" fill="#E8EDF5"/>
  <path d="M0 -190 C65 -100 65 40 35 100 H12 Q48 -75 0 -190Z" fill="#B0BED3"/>
  <path d="M0 -190 Q-43 -150 -55 -105 H55 Q43 -150 0 -190Z" fill="#EF4444"/>
  <circle cy="-40" r="36" fill="#64748B"/>
  <circle cy="-40" r="28" fill="#16324F"/>
  <path d="M-18 -45 Q-15 -62 5 -61" fill="none" stroke="#7DD3FC" stroke-width="5" stroke-linecap="round"/>
  <rect x="-36" y="85" width="72" height="20" rx="7" fill="#475569"/>
</g>
<g fill="#FBBF24">
  <path d="M125 90 L132 108 L150 115 L132 122 L125 140 L118 122 L100 115 L118 108Z"/>
  <path d="M650 380 L656 395 L671 401 L656 407 L650 422 L644 407 L629 401 L644 395Z"/>
</g>
<circle cx="650" cy="90" r="7" fill="#818CF8"/>
<circle cx="180" cy="410" r="5" fill="#38BDF8"/>
<circle cx="580" cy="500" r="4" fill="#F472B6"/>
</svg>

Follow the example's visual quality and concise geometry, not its subject.

Generate original artwork. Return only the complete SVG.`,

  diagram: `You plan diagrams. You decide what the boxes say and how they connect; software works out every position and size.
Return only JSON, without Markdown:
{"kind":"diagram","layout":"flow","direction":"down","title":"...","nodes":[{"id":"a","label":"...","shape":"box","color":"blue"}],"edges":[{"from":"a","to":"b","label":"..."}]}

- layout: "flow" for processes, decisions, architecture and hierarchies; "mindmap" for ideas around one central topic (exactly one root, every other node has one parent, no edge labels); "cycle" for a loop of 3 or more steps, where each step has one edge to the next and the last returns to the first.
- direction (flow only): "down", or "right" for short pipelines and system architecture.
- shape: "box" by default, "diamond" for a yes/no decision, "ellipse" for start and end.
- color, optional: gray, blue, green, amber, red, purple, teal or pink. Use the same color for things of the same kind, and only a few colors.
- Edge label: only when it adds meaning, such as Yes and No after a decision. At most 4 words. "dashed": true marks an optional or indirect connection.
- Node label: 1 to 8 words. title: short.
- Use 4 to 20 nodes, or as many as the request needs, up to 60. Every id is unique and every edge uses existing ids.
- Be specific and correct. Never return coordinates, sizes or other keys.`,
  math: `Return a compact editable mathematical definition as JSON only: {"kind":"math","definition":{...}}. Use schemaVersion 1, mode cartesian|polar|parametric|implicit, expressions (one except two for parametric), numeric variables, domain [min,max], settings {samples:32..2000,scale,axes,grid}; optional animation {name,duration,loop,speed,dynamicGeometry,positionExpressions:[x(time),y(time)],trailSeconds,epicycles:[{radius,frequency}]}. Supported operators + - * / ^ and parentheses; constants pi,e,tau; functions sin cos tan asin acos atan atan2 sinh cosh tanh sqrt abs floor ceil round exp ln log min max pow sign. Curve variable t, polar variable theta, animation time variable time. Keep geometry and sampling bounded. No code or extra keys.`,
} satisfies Record<VectorTask, string>;
