import { readShapes, textOf, writeShapes } from "./clipboard";
import { OWN_CURSORS } from "./cursors";
import axios from "../axios/index";
import { BACKEND_URL } from "../Config";
import {
  Camera,
  CanvasRenderer,
  CommandHistory,
  FreehandBuilder,
  Scene,
  attachArrow,
  attachedTo,
  attachmentTarget,
  boundsOf,
  centerOf,
  convertMathElement,
  createPlotTrace,
  cutElement,
  detach,
  exportSvg,
  forgetTextWidths,
  compileSvg,
  frameContains,
  geometryBoundsOf,
  hitFrameHandle,
  strokeSelection,
  intersects,
  isLight,
  onLightBackground,
  moveEndpoint,
  bendLine,
  plotTraceDone,
  resizeFrame,
  resizeElement,
  resizeInFrame,
  rotateElement,
  selectionFrame,
  sweptIntersects,
  translateElement,
  unionBounds,
  fontSizeOf,
  withConnections,
  withNewIds,
  worldOutline,
  type Bounds,
  type CanvasElement,
  type ElementChange,
  type HistoryEntry,
  type PlotTrace,
  type SelectionFrame,
  type SelectionHandle,
  type ToolPoint,
  PICTURE_PADDING,
  placeAnswers,
  placeText,
  type Answer,
  type PictureContent,
} from "@repo/canvas-engine";
import {
  sampleMath,
  simulationTimeAt,
  type MathDefinition,
  type SimulationConfig,
} from "@repo/math-engine";
import {
  applyMutation,
  changedId,
  changedKeys,
  isSame,
  type Mutation,
} from "@repo/common/mutations";
import { CanvasCollaborationAdapter } from "./collaboration";
import { emitCanvasEvent, type SelectionInfo } from "./events";
import { canvasFontFace, loadCanvasFont } from "./font";
import { TOOL_KEYS, isOverlayOpen, isTypingTarget } from "./keyboard";
import { TextEditor } from "./textEditor";
import {
  DEFAULT_BACKGROUND,
  DEFAULT_STYLE,
  DRAW_SPEEDS,
  type CanvasCommand,
  type CanvasStyle,
  type DrawingMode,
  type RoomRole,
  type Shape,
  type ToolSettings,
} from "./types";

export type { Shape } from "./types";

type Point = { x: number; y: number };
type MathElement = Extract<CanvasElement, { type: "mathematical" }>;
type TextElement = Extract<CanvasElement, { type: "text" }>;
type ShapeMode = "rect" | "circle" | "triangle" | "line" | "arrow";

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
/** The server accepts at most this many operations per message. */
const MAX_BATCH = 100;
const PREVIEW_INTERVAL_MS = 50;
const MATH_PREVIEW_ID = "math-preview";
/** How each part of an AI drawing comes in, and how far apart at most. */
const APPEAR_MS = 220;
const MAX_STAGGER_MS = 600;
/** How long the line around something that was looked for stays. */
const POINT_MS = 1400;
const SHAPE_MODES: readonly DrawingMode[] = [
  "rect",
  "circle",
  "triangle",
  "line",
  "arrow",
];

type Transform = {
  kind: "transform";
  action: "move" | "resize" | "rotate" | "endpoint" | "bend";
  handle: SelectionHandle | null;
  start: Point;
  frame: SelectionFrame;
  originals: Map<string, CanvasElement>;
  /** Moving with Alt held leaves the originals and drops copies. */
  duplicate: boolean;
  moved: boolean;
  /** Selection to apply if this turns out to be a click rather than a drag. */
  clickSelection: string[] | null;
};

type SaveOperation = Mutation<CanvasElement>;

type Gesture =
  | { kind: "pan"; last: Point; origin: Point; moved: boolean; button: number }
  | { kind: "pinch" }
  | { kind: "draw"; mode: ShapeMode; start: Point; current: Point }
  | { kind: "freehand" }
  | { kind: "erase"; path: Point[]; hits: Set<string>; precise: boolean }
  | { kind: "marquee"; start: Point; current: Point; base: string[] }
  | { kind: "text" }
  | { kind: "place-plot"; last: Point }
  | Transform;

export type InitDrawOptions = {
  modeRef: React.RefObject<DrawingMode>;
  styleRef: React.RefObject<CanvasStyle>;
  settingsRef: React.RefObject<ToolSettings>;
  socket: WebSocket | null;
  room: { id: number; role: RoomRole };
};

export type CanvasControls = Awaited<ReturnType<typeof initDraw>>;

/** Rejects shapes the renderer could not measure, from old rows or other clients. */
function isRenderable(value: unknown): value is CanvasElement {
  if (!value || typeof value !== "object") return false;
  const element = value as CanvasElement;
  if (typeof element.id !== "string" || typeof element.type !== "string")
    return false;
  try {
    return Object.values(boundsOf(element)).every(Number.isFinite);
  } catch {
    return false;
  }
}

function snapAngle(origin: Point, point: Point, step = Math.PI / 12) {
  const length = Math.hypot(point.x - origin.x, point.y - origin.y);
  const angle =
    Math.round(Math.atan2(point.y - origin.y, point.x - origin.x) / step) *
    step;
  return {
    x: origin.x + Math.cos(angle) * length,
    y: origin.y + Math.sin(angle) * length,
  };
}

export default async function initDraw(
  canvas: HTMLCanvasElement,
  options: InitDrawOptions,
) {
  const { modeRef, styleRef, settingsRef, room } = options;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser does not support canvas drawing");
  const ctx = context;
  const roomId = room.id;
  const readOnly = room.role === "VIEWER";
  const viewKey = `penparty:view:${roomId}`;

  const scene = new Scene();
  const camera = new Camera(MIN_ZOOM, MAX_ZOOM);
  const renderer = new CanvasRenderer(canvas, ctx, () => {
    renderer.invalidateScene();
    scheduleRender();
  });
  const history = new CommandHistory(100);
  const freehand = new FreehandBuilder(() => camera.zoom);

  let disposed = false;
  let selectedIds: string[] = [];
  let gesture: Gesture | null = null;
  let plotClicked = false;
  let clipboard: CanvasElement[] = [];
  /** Whether the last press was in a panel with text to copy, as the chat. */
  let isReading = false;
  let spaceDown = false;
  let penSeen = false;
  let lastPointer: Point | null = null;
  const touches = new Map<number, Point>();
  /** Holding Command or Control keeps arrows from attaching to shapes. */
  const modifiers = { shift: false, alt: false, command: false };
  /** The shape an arrow would attach to if it were started here. */
  let hoveredTarget: string | null = null;

  /** Unsaved local geometry drawn above the scene during a transform. */
  const transformPreviews = new Map<string, CanvasElement>();
  let generatedPreview: CanvasElement[] = [];
  let previewReplaces: ReadonlySet<string> = new Set();
  let previewShownAt = 0;
  let pointedAt: { bounds: Bounds; at: number } | null = null;
  let mathPreview: MathElement | null = null;
  let mathPreviewTime = 0;
  /** Where the preview sits on the canvas, and so where it will be plotted. */
  let mathPreviewAt: Point | null = null;
  /** Plots being drawn live. They are already saved; only the drawing plays. */
  const plotTraces = new Map<
    string,
    {
      trace: PlotTrace;
      element: MathElement;
      /** What its curve follows from. */
      traced: string;
      startedAt: number;
      speed: number;
      own: boolean;
    }
  >();
  /** Plots that someone else is about to add and wants drawn live. */
  const expectedTraces = new Map<
    string,
    { speed: number; timer: ReturnType<typeof setTimeout> }
  >();
  const remotePreviews = new Map<
    number,
    { elements: CanvasElement[]; expires: ReturnType<typeof setTimeout> }
  >();

  // --------------------------------------------------
  // Rendering
  // --------------------------------------------------
  let renderFrame = 0;
  let renderedCamera = "";
  let renderedVisibility = "";
  let emittedViewport = "";
  let previewing = false;
  let emittedSelection = "";
  let emittedHistory = "";
  let minimapItems: { version: number; items: Bounds[] } = {
    version: -1,
    items: [],
  };

  function scheduleRender() {
    if (renderFrame || disposed) return;
    renderFrame = requestAnimationFrame(() => {
      renderFrame = 0;
      render();
    });
  }

  function render() {
    const cameraKey = `${camera.x},${camera.y},${camera.zoom}`;
    if (cameraKey !== renderedCamera) {
      renderedCamera = cameraKey;
      renderer.invalidateScene();
      textEditor.layout();
    }

    const previews = new Map<string, CanvasElement>();
    const hidden = new Set<string>();
    for (const [userId, preview] of remotePreviews)
      for (const element of preview.elements) {
        if (scene.get(element.id)) hidden.add(element.id);
        previews.set(`${userId}:${element.id}`, element);
      }
    const drawn = currentDrawing();
    if (drawn) previews.set(drawn.id, drawn);
    for (const [id, element] of transformPreviews) {
      previews.set(id, element);
      hidden.add(id);
    }
    if (mathPreview) previews.set(MATH_PREVIEW_ID, mathPreview);
    generatedPreview.forEach((element, index) => {
      const shown = appeared(index);
      previews.set(
        element.id,
        shown < 1
          ? { ...element, opacity: (element.opacity ?? 1) * shown }
          : element,
      );
    });
    for (const id of previewReplaces) hidden.add(id);
    if (textEditor.editingId) hidden.add(textEditor.editingId);
    previewing = previews.size > 0 || !!textEditor.editingId;
    const traces = currentTraces();
    for (const id of traces.keys()) hidden.add(id);
    const dimmed: ReadonlySet<string> =
      gesture?.kind === "erase" && !gesture.precise ? gesture.hits : new Set();

    const visibilityKey = `${[...hidden].join()}|${[...dimmed].join()}`;
    if (visibilityKey !== renderedVisibility) {
      renderedVisibility = visibilityKey;
      renderer.invalidateScene();
    }

    const times = new Map(simulationTimes);
    times.set(MATH_PREVIEW_ID, mathPreviewTime);
    renderer.render(
      scene,
      camera,
      new Set(
        textEditor.editingId
          ? []
          : selectedIds.filter(
              (id) => !traces.has(id) && !previewReplaces.has(id),
            ),
      ),
      previews,
      hidden,
      times,
      {
        dimmed,
        traces,
        grid: {
          pattern: settingsRef.current.background.pattern,
          light: isLight(settingsRef.current.background.color),
        },
        handles:
          !readOnly &&
          modeRef.current === "select" &&
          !(gesture?.kind === "transform" && gesture.moved),
      },
    );
    drawGestureOverlay();
    emitState();
    if (traces.size || appeared(generatedPreview.length - 1) < 1 || pointedAt)
      scheduleRender();
  }

  /** How much there is to see of a part of the preview, which comes in bit by bit. */
  function appeared(index: number) {
    if (index < 0 || reducedMotion.matches) return 1;
    const wait = Math.min(
      index * 40,
      (index / generatedPreview.length) * MAX_STAGGER_MS,
    );
    const passed = performance.now() - previewShownAt - wait;
    return Math.max(0, Math.min(1, passed / APPEAR_MS));
  }

  /** A line around what the view just moved to, which fades away. */
  function drawPointedAt() {
    if (!pointedAt) return;
    const passed = (performance.now() - pointedAt.at) / POINT_MS;
    if (passed >= 1) {
      pointedAt = null;
      return;
    }
    const { bounds } = pointedAt;
    const a = camera.worldToScreen(bounds.minX, bounds.minY);
    const b = camera.worldToScreen(bounds.maxX, bounds.maxY);
    // Closes in on it while the view arrives, then rests, then fades.
    const near = reducedMotion.matches
      ? 1
      : 1 - (1 - Math.min(1, passed / 0.3)) ** 3;
    const gap = 10 + (1 - near) * 22;
    ctx.globalAlpha = Math.min(1, passed / 0.12, (1 - passed) / 0.35);
    ctx.strokeStyle = "#ffeb3b";
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    ctx.strokeRect(
      a.x - gap,
      a.y - gap,
      b.x - a.x + gap * 2,
      b.y - a.y + gap * 2,
    );
    ctx.globalAlpha = 1;
  }

  /** In a fixed order, as the database returns the fields in its own. */
  const tracedPart = (element: CanvasElement | undefined) =>
    element?.type === "mathematical"
      ? JSON.stringify(
          [element.x, element.y, element.definition],
          (_, value) =>
            value && typeof value === "object" && !Array.isArray(value)
              ? Object.fromEntries(
                  Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
                )
              : value,
        )
      : "";

  /** Elapsed time of every live drawing, ending those that are finished. */
  function currentTraces() {
    const frames = new Map<string, { trace: PlotTrace; elapsed: number }>();
    for (const [id, item] of plotTraces) {
      const element = scene.get(id);
      const frame = {
        trace: item.trace,
        elapsed: (performance.now() - item.startedAt) * item.speed,
      };
      // Another curve or place, by anyone, ends the drawing. It goes on in a
      // new color or width.
      const changed =
        element !== item.element && tracedPart(element) !== item.traced;
      if (element?.type === "mathematical") item.element = element;
      if (changed || transformPreviews.has(id) || plotTraceDone(frame))
        finishTrace(id);
      else frames.set(id, frame);
    }
    return frames;
  }

  function startTrace(id: string, speed: number, own: boolean) {
    const element = scene.get(id);
    if (element?.type !== "mathematical") return;
    if (playbacks.has(id)) controlSimulations([id], "pause");
    plotTraces.set(id, {
      trace: createPlotTrace(element),
      element,
      traced: tracedPart(element),
      startedAt: performance.now(),
      speed,
      own,
    });
    if (reducedMotion.matches) finishTrace(id);
    scheduleRender();
  }

  function finishTrace(id: string) {
    plotTraces.delete(id);
    if (playbacks.has(id)) controlSimulations([id], "restart");
    scheduleRender();
  }

  /** Shows this person's live drawings complete. False if there were none. */
  function skipTraces() {
    const own = [...plotTraces].filter(([, item]) => item.own);
    for (const [id] of own) finishTrace(id);
    return own.length > 0;
  }

  /** Lets everyone in the room watch; each browser animates on its own. */
  function announceTrace(id: string) {
    collaboration.sendEphemeral({
      type: "canvas:preview",
      roomId,
      preview: {
        active: false,
        elements: [],
        draw: id,
        speed: settingsRef.current.drawSpeed,
      },
    });
  }

  function expectTrace(id: string, requested: unknown) {
    const speed = DRAW_SPEEDS.find((value) => value === requested) ?? 1;
    if (scene.get(id)) {
      startTrace(id, speed, false);
      return;
    }
    clearTimeout(expectedTraces.get(id)?.timer);
    expectedTraces.set(id, {
      speed,
      timer: setTimeout(() => expectedTraces.delete(id), 5000),
    });
  }

  function currentDrawing(): CanvasElement | null {
    if (gesture?.kind === "freehand")
      return {
        ...newStyle("freehand"),
        id: "local-drawing",
        type: "freehand",
        points: freehand.getRawPoints(),
      };
    if (gesture?.kind === "draw") {
      const shape = buildShape(gesture);
      return shape && { ...shape, id: "local-drawing" };
    }
    return null;
  }

  /** Shapes the arrow in hand is attached to, or would be. */
  function attachmentTargets() {
    if (gesture?.kind === "draw") {
      const arrow = currentDrawing();
      return arrow ? attachedTo(arrow) : [];
    }
    if (gesture?.kind === "transform") {
      const [only, ...others] = gesture.originals.keys();
      const arrow = others.length ? null : transformPreviews.get(only!);
      return arrow?.type === "arrow" ? attachedTo(arrow) : [];
    }
    return hoveredTarget && !gesture ? [hoveredTarget] : [];
  }

  function drawGestureOverlay() {
    const dpr = canvas.width / Math.max(1, canvas.clientWidth);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPointedAt();
    for (const id of attachmentTargets()) {
      const target = scene.get(id);
      if (!target) continue;
      ctx.beginPath();
      for (const path of worldOutline(target)) {
        path.forEach((point, index) => {
          const { x, y } = camera.worldToScreen(point.x, point.y);
          if (index) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.closePath();
      }
      ctx.lineJoin = "round";
      ctx.strokeStyle = overlayInk(0.45);
      ctx.lineWidth = (target.strokeWidth ?? 1) * camera.zoom + 8;
      ctx.stroke();
    }
    if (gesture?.kind === "marquee") {
      const a = camera.worldToScreen(gesture.start.x, gesture.start.y);
      const b = camera.worldToScreen(gesture.current.x, gesture.current.y);
      ctx.beginPath();
      ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.fillStyle = "rgba(255, 235, 59, 0.1)";
      ctx.fill();
      strokeSelection(ctx);
    } else if (gesture?.kind === "erase" && gesture.precise) {
      ctx.strokeStyle = "rgba(128, 128, 128, 0.35)";
      ctx.lineWidth = settingsRef.current.eraserSize;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.beginPath();
      gesture.path.forEach((point, index) => {
        const { x, y } = camera.worldToScreen(point.x, point.y);
        if (index) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Ink for marks drawn over the canvas. */
  function overlayInk(alpha: number) {
    return isLight(settingsRef.current.background.color)
      ? `rgba(17, 17, 17, ${alpha})`
      : `rgba(245, 245, 242, ${alpha})`;
  }

  /** Tells the interface what changed, and only when it did. */
  function emitState() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const viewport = `${renderedCamera},${width},${height},${scene.version},${previewing}`;
    if (viewport !== emittedViewport) {
      emittedViewport = viewport;
      if (minimapItems.version !== scene.version) {
        const elements = scene.all();
        const stride = Math.max(1, Math.ceil(elements.length / 300));
        minimapItems = {
          version: scene.version,
          items: elements
            .filter((_, index) => index % stride === 0)
            .map((element) => scene.getBounds(element.id)!),
        };
      }
      emitCanvasEvent("viewport", {
        zoom: camera.zoom,
        offsetX: camera.x,
        offsetY: camera.y,
        width,
        height,
        content: scene.contentBounds(),
        previewing,
        items: minimapItems.items,
      });
      saveViewSoon();
    }
    const selection = `${selectedIds.join()}|${selectedIds.length ? scene.version : ""}`;
    if (selection !== emittedSelection) {
      emittedSelection = selection;
      emitCanvasEvent("selection", describeSelection());
    }
    const canUndo =
      history.canUndo ||
      !!liveEdit ||
      [...pendingHistory.values()].some((item) => item.action === "push");
    const historyKey = `${canUndo}|${history.canRedo}`;
    if (historyKey !== emittedHistory) {
      emittedHistory = historyKey;
      emitCanvasEvent("history", { canUndo, canRedo: history.canRedo });
    }
    // After the selection above, so listeners already know which plot it is.
    if (plotClicked) {
      plotClicked = false;
      emitCanvasEvent("plot-click", null);
    }
  }

  function describeSelection(): SelectionInfo {
    const elements = selectedElements();
    const shared = <T,>(read: (element: CanvasElement) => T): T | undefined => {
      const values = new Set(elements.map(read));
      return values.size === 1 ? [...values][0] : undefined;
    };
    const texts = elements.filter((e): e is TextElement => e.type === "text");
    const sizes = new Set(texts.map((e) => Math.round(fontSizeOf(e))));
    const only = elements.length === 1 ? elements[0]! : null;
    return {
      count: elements.length,
      types: [...new Set(elements.map((element) => element.type))],
      grouped: elements.some((element) => element.groupId),
      math:
        only?.type === "mathematical"
          ? (only.definition as MathDefinition)
          : null,
      style: {
        strokeColor: shared((e) =>
          e.type === "text" ? (e.fillColor ?? e.strokeColor) : e.strokeColor,
        ),
        strokeWidth: shared((e) => e.strokeWidth ?? 1),
        strokeStyle: shared((e) => e.strokeStyle ?? "solid"),
        fillColor: shared((e) => e.fillColor ?? null),
        opacity: shared((e) => e.opacity ?? 1),
        fontSize: sizes.size === 1 ? [...sizes][0] : undefined,
      },
    };
  }

  // --------------------------------------------------
  // Simulations
  // --------------------------------------------------
  type Playback = {
    elapsed: number;
    time: number;
    lastFrame: number;
    playing: boolean;
    config: SimulationConfig;
  };
  const simulationTimes = new Map<string, number>();
  const playbacks = new Map<string, Playback>();
  let simulationFrame = 0;
  let simulationRenderAt = 0;
  let simulationUiAt = 0;

  function registerSimulation(element: CanvasElement) {
    const config =
      element.type === "mathematical" ? element.definition.animation : null;
    if (!config) {
      forgetSimulation(element.id);
      return;
    }
    const playback = playbacks.get(element.id);
    if (playback) playback.config = config;
    else {
      playbacks.set(element.id, {
        elapsed: 0,
        time: 0,
        lastFrame: 0,
        playing: false,
        config,
      });
      simulationTimes.set(element.id, 0);
    }
  }

  function forgetSimulation(id: string) {
    playbacks.delete(id);
    simulationTimes.delete(id);
  }

  function runSimulationFrame(timestamp: number) {
    simulationFrame = 0;
    let shown: [string, Playback] | null = null;
    for (const [id, playback] of playbacks) {
      if (!playback.playing) continue;
      const previous = playback.lastFrame || timestamp;
      playback.elapsed += Math.min(
        0.1,
        Math.max(0, (timestamp - previous) / 1000),
      );
      playback.lastFrame = timestamp;
      playback.time = simulationTimeAt(playback.elapsed, playback.config);
      simulationTimes.set(id, playback.time);
      if (
        !playback.config.loop &&
        playback.elapsed * playback.config.speed >= playback.config.duration
      )
        playback.playing = false;
      if (!shown || selectedIds.includes(id)) shown = [id, playback];
    }
    if (!shown) return;
    const [id, { time, playing }] = shown;
    // The final frame always reports, so the panel does not stay on "playing".
    if (!playing || timestamp - simulationUiAt >= 100) {
      simulationUiAt = timestamp;
      emitCanvasEvent("simulation-time", { id, time, playing });
    }
    if (timestamp - simulationRenderAt >= 33) {
      simulationRenderAt = timestamp;
      const viewport = camera.viewport(canvas.clientWidth, canvas.clientHeight);
      for (const playingId of simulationTimes.keys()) {
        const bounds = scene.getBounds(playingId);
        if (bounds && intersects(bounds, viewport)) {
          scheduleRender();
          break;
        }
      }
    }
    if ([...playbacks.values()].some((playback) => playback.playing))
      simulationFrame = requestAnimationFrame(runSimulationFrame);
  }

  function controlSimulations(
    ids: readonly string[],
    action: "play" | "pause" | "restart" | "seek",
    value = 0,
  ) {
    const now = performance.now();
    let found = false;
    for (const id of ids) {
      const playback = playbacks.get(id);
      if (!playback) continue;
      found = true;
      const { config } = playback;
      playback.lastFrame = now;
      playback.playing = action === "play" || action === "restart";
      if (
        action === "restart" ||
        // Playing again after a one-shot run has finished starts it over.
        (action === "play" &&
          !config.loop &&
          playback.elapsed * config.speed >= config.duration)
      )
        playback.elapsed = playback.time = 0;
      else if (action === "seek") {
        playback.time = Math.max(0, Math.min(config.duration, value));
        playback.elapsed = playback.time / Math.max(0.01, config.speed);
      }
      simulationTimes.set(id, playback.time);
    }
    if (!found) return false;
    renderer.invalidateScene();
    scheduleRender();
    if (!simulationFrame && action !== "pause" && action !== "seek")
      simulationFrame = requestAnimationFrame(runSimulationFrame);
    return true;
  }

  // --------------------------------------------------
  // Changes, history and saving
  // --------------------------------------------------
  type PendingHistory = {
    entry: HistoryEntry;
    action: "push" | "undo" | "redo";
    remaining: Set<string>;
  };
  const pendingHistory = new Map<string, PendingHistory>();
  /** The drawing exactly as the server has it at `revision`. */
  const confirmed = new Map<string, CanvasElement>();
  /**
   * Changes made here that are not part of `confirmed` yet, oldest first. What
   * is on screen is always `confirmed` with these on top, so everyone ends up
   * with the same drawing, in whatever order the messages arrive.
   */
  const unconfirmed = new Map<
    string,
    {
      operation: SaveOperation;
      /** The revision that includes it, once the server has told. */
      savedAt?: number;
      /** It made no difference, so that revision belongs to someone else. */
      unchanged?: boolean;
    }
  >();
  const queuedHistory: Array<"undo" | "redo"> = [];
  let revision = 0;
  /** The newest revision heard of since the last sync was asked for. */
  let newestRevision = 0;
  /** Rapid edits (slider drags, held arrow keys) saved as a single change. */
  let liveEdit: {
    label: string;
    ids: readonly string[];
    before: Map<string, CanvasElement>;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  const collaboration = new CanvasCollaborationAdapter(handleServerMessage);

  function setLocalElement(id: string, element: CanvasElement | null) {
    if (element) {
      scene.set(element);
      registerSimulation(element);
    } else {
      scene.delete(id);
      forgetSimulation(id);
      if (selectedIds.includes(id))
        selectedIds = selectedIds.filter((selected) => selected !== id);
    }
    renderer.invalidateScene();
    scheduleRender();
  }

  /** Shows elements as they are with the changes made here. */
  function refresh(ids: Iterable<string>) {
    const next = new Map([...ids].map((id) => [id, confirmed.get(id)]));
    for (const { operation } of unconfirmed.values()) {
      const id = changedId(operation);
      if (next.has(id)) next.set(id, applyMutation(next.get(id), operation));
    }
    for (const [id, element] of next) {
      // Still being changed, which is not among the changes yet.
      if (liveEdit?.before.has(id)) continue;
      if (element && !isRenderable(element)) continue;
      if (!isSame(scene.get(id), element)) setLocalElement(id, element ?? null);
    }
  }

  /** Applies changes locally at once and queues them for saving. */
  function commit(
    label: string,
    changes: ElementChange[],
    options: { clear?: boolean } = {},
  ) {
    if (readOnly || !changes.length) return false;
    flushLiveEdit();
    const direct = new Map(changes.map((change) => [change.id, change]));
    const all = [
      ...withConnections(
        scene,
        new Map(changes.map(({ id, after }) => [id, after])),
      ),
    ].map(([id, after]): ElementChange => ({
      id,
      before: direct.get(id)?.before ?? scene.get(id) ?? null,
      after,
    }));
    return persist({ label, changes: all }, "push", options);
  }

  function commitLive(
    label: string,
    ids: string[],
    update: (element: CanvasElement) => CanvasElement,
  ) {
    if (readOnly) return;
    if (
      liveEdit &&
      (liveEdit.label !== label ||
        ids.length !== liveEdit.ids.length ||
        ids.some((id) => !liveEdit!.ids.includes(id)))
    )
      flushLiveEdit();
    const elements = ids
      .map((id) => scene.get(id))
      .filter((element): element is CanvasElement => !!element);
    if (!elements.length) return;
    if (liveEdit) clearTimeout(liveEdit.timer);
    const before = liveEdit?.before ?? new Map<string, CanvasElement>();
    const changed = withConnections(
      scene,
      new Map(elements.map((element) => [element.id, update(element)])),
    );
    // Attached arrows can join in later, as they come within reach.
    for (const id of changed.keys())
      if (!before.has(id)) before.set(id, scene.get(id)!);
    liveEdit = {
      label,
      ids: [...ids],
      before,
      timer: setTimeout(flushLiveEdit, 350),
    };
    for (const [id, element] of changed) setLocalElement(id, element);
  }

  function flushLiveEdit() {
    if (!liveEdit) return;
    const { label, before, timer } = liveEdit;
    clearTimeout(timer);
    liveEdit = null;
    const changes: ElementChange[] = [];
    for (const [id, original] of before) {
      const after = scene.get(id);
      if (after && after !== original)
        changes.push({ id, before: original, after });
    }
    if (changes.length) persist({ label, changes }, "push");
    refresh(before.keys());
  }

  function persist(
    entry: HistoryEntry,
    action: PendingHistory["action"],
    { clear = false }: { clear?: boolean } = {},
  ) {
    const operations = entry.changes.flatMap((change): SaveOperation[] => {
      const source = action === "undo" ? change.after : change.before;
      const target = action === "undo" ? change.before : change.after;
      const operationId = crypto.randomUUID();
      if (!target)
        return source
          ? [{ kind: "delete", operationId, elementId: change.id }]
          : [];
      if (!source) return [{ kind: "create", operationId, element: target }];
      // Only these, so that what others change about it meanwhile stays.
      const changed = changedKeys(source, target);
      return changed.length
        ? [{ kind: "update", operationId, element: target, changed }]
        : [];
    });
    if (!operations.length) return true;
    const batches: Array<typeof operations> = [];
    for (let start = 0; start < operations.length; start += MAX_BATCH)
      batches.push(operations.slice(start, start + MAX_BATCH));
    const pending: PendingHistory = {
      entry,
      action,
      remaining: new Set(operations.map((item) => item.operationId)),
    };
    for (const operation of operations) {
      unconfirmed.set(operation.operationId, { operation });
      pendingHistory.set(operation.operationId, pending);
    }
    refresh(operations.map(changedId));
    for (const batch of batches) {
      const sent = collaboration.sendPersistent({
        type: "canvas:batch",
        roomId,
        operations: batch,
        ...(clear ? { clear: true } : {}),
        // Later batches would conflict with the revision the first one creates.
        ...(action !== "push" && batches.length === 1
          ? { expectedRevision: revision }
          : {}),
      });
      if (!sent) {
        rollBack(pending);
        return false;
      }
    }
    scheduleRender();
    return true;
  }

  function rollBack(pending: PendingHistory) {
    const { entry, action, remaining } = pending;
    collaboration.reject([...remaining]);
    for (const id of remaining) {
      pendingHistory.delete(id);
      unconfirmed.delete(id);
    }
    // Back to what the server has, which others may have changed since.
    refresh(entry.changes.map(({ id }) => id));
    if (action === "undo") history.restoreUndo(entry);
    else if (action === "redo") history.restoreRedo(entry);
  }

  function acknowledge(results: Array<{ operationId: string }>) {
    for (const { operationId } of results) {
      const pending = pendingHistory.get(operationId);
      if (!pending) continue;
      pendingHistory.delete(operationId);
      pending.remaining.delete(operationId);
      if (pending.remaining.size) continue;
      if (pending.action === "push") history.push(pending.entry);
      else if (pending.action === "undo") history.commitUndo(pending.entry);
      else history.commitRedo(pending.entry);
    }
    runQueuedHistory();
    scheduleRender();
  }

  function performHistory(action: "undo" | "redo") {
    if (readOnly) return;
    flushLiveEdit();
    // Entries become undoable once saved. Pressing undo right after drawing
    // waits for that instead of being ignored.
    if (queuedHistory.length < 50) queuedHistory.push(action);
    runQueuedHistory();
  }

  function runQueuedHistory() {
    while (queuedHistory.length && !pendingHistory.size) {
      const action = queuedHistory.shift()!;
      const entry = action === "undo" ? history.takeUndo() : history.takeRedo();
      if (entry) persist(entry, action);
    }
    scheduleRender();
  }

  function requestSync() {
    // One that is running may end too early. That shows once it is done.
    if (collaboration.sync(roomId, revision)) newestRevision = 0;
  }

  function remeasureText() {
    forgetTextWidths();
    for (const element of scene.all())
      if (element.type === "text") scene.set(element);
    renderer.invalidateScene();
    scheduleRender();
  }

  function replaceScene(elements: unknown[]) {
    scene.clear();
    const playing = new Set(playbacks.keys());
    for (const element of elements)
      if (isRenderable(element)) {
        scene.set(element);
        registerSimulation(element);
        playing.delete(element.id);
      }
    for (const id of playing) forgetSimulation(id);
    selectedIds = selectedIds.filter((id) => scene.get(id));
    renderer.invalidateScene();
    scheduleRender();
  }

  /** Starts from the drawing as it is saved, with the changes made here on top. */
  function openSaved(elements: unknown, savedRevision: unknown) {
    flushLiveEdit();
    confirmed.clear();
    for (const element of Array.isArray(elements) ? elements : [])
      if (typeof element?.id === "string") confirmed.set(element.id, element);
    revision = Number(savedRevision) || 0;
    for (const [id, { savedAt }] of unconfirmed)
      if (savedAt !== undefined && savedAt <= revision) unconfirmed.delete(id);
    const shown = new Map(confirmed);
    for (const { operation } of unconfirmed.values()) {
      const id = changedId(operation);
      const element = applyMutation(shown.get(id), operation);
      if (element) shown.set(id, element);
      else shown.delete(id);
    }
    replaceScene([...shown.values()]);
  }

  /** Moves changes the server has saved from on top into the saved drawing. */
  function settle() {
    const touched = new Set<string>();
    const saved = [...unconfirmed.values()]
      .filter(({ savedAt }) => savedAt !== undefined)
      .sort((a, b) => a.savedAt! - b.savedAt!);
    for (const { operation, savedAt, unchanged } of saved) {
      const id = changedId(operation);
      if (savedAt! > revision) {
        // Something of someone else comes first, and is on its way.
        if (unchanged || savedAt! > revision + 1) continue;
        const element = applyMutation(confirmed.get(id), operation);
        if (element) confirmed.set(id, element);
        else confirmed.delete(id);
        revision = savedAt!;
      }
      unconfirmed.delete(operation.operationId);
      touched.add(id);
    }
    refresh(touched);
  }

  // biome-ignore lint/suspicious/noExplicitAny: messages of the server take many shapes, checked below.
  function applyOperation(operation: any) {
    const next = Number(operation.revision);
    if (!Number.isSafeInteger(next)) return;
    newestRevision = Math.max(newestRevision, next);
    if (next <= revision) return;
    if (next !== revision + 1) {
      requestSync();
      return;
    }
    const kind = String(operation.kind).replace("_element", "");
    const { payload } = operation;
    const element = operation.element ?? payload?.element ?? payload;
    const id: unknown = operation.elementId ?? element?.id;
    const own = unconfirmed.has(operation.operationId);
    if (!own && typeof id === "string") {
      // What is being changed here right now goes on top of it.
      if (liveEdit?.before.has(id)) flushLiveEdit();
      history.invalidate([id]);
    }
    unconfirmed.delete(operation.operationId);
    revision = next;
    if (typeof id === "string") {
      if (kind === "delete") confirmed.delete(id);
      else confirmed.set(id, element);
      refresh([id]);
      const expected = kind !== "delete" && expectedTraces.get(id);
      if (expected && scene.get(id)) {
        clearTimeout(expected.timer);
        expectedTraces.delete(id);
        startTrace(id, expected.speed, false);
      }
    }
    settle();
    scheduleRender();
  }

  // biome-ignore lint/suspicious/noExplicitAny: messages of the server take many shapes, checked below.
  function handleServerMessage(data: any, syncedFrom: number | null) {
    if (disposed || !data) return;
    switch (data.type) {
      case "canvas:ack": {
        const results: Array<{
          operationId: string;
          revision?: number;
          unchanged?: boolean;
        }> = Array.isArray(data.operationIds) ? data.operationIds : [];
        if (data.error) {
          const groups = new Set(
            results
              .map((item) => pendingHistory.get(item.operationId))
              .filter((item): item is PendingHistory => !!item),
          );
          queuedHistory.length = 0;
          for (const group of groups) rollBack(group);
          if (groups.size)
            emitCanvasEvent(
              "error",
              data.error === "operation_conflict"
                ? "Someone else changed this first, so your change was undone."
                : "That change was not allowed and has been undone.",
            );
          requestSync();
          return;
        }
        collaboration.acknowledge(results);
        for (const { operationId, revision: savedAt, unchanged } of results) {
          const item = unconfirmed.get(operationId);
          if (item)
            Object.assign(item, { savedAt: Number(savedAt), unchanged });
        }
        newestRevision = Math.max(newestRevision, Number(data.revision) || 0);
        settle();
        acknowledge(results);
        if (Number(data.revision) > revision) requestSync();
        return;
      }
      case "canvas:sync": {
        if (data.mode === "snapshot") {
          // Changes that arrived while this one was on its way are newer.
          const isOld =
            data.revision < revision && data.revision >= (syncedFrom ?? 0);
          if (!isOld) {
            history.invalidate([
              ...scene.all().map((element) => element.id),
              ...(data.elements as CanvasElement[]).map(({ id }) => id),
            ]);
            openSaved(data.elements, data.revision);
          }
        } else if (Array.isArray(data.operations))
          data.operations.forEach(applyOperation);
        if (data.hasMore || newestRevision > revision) requestSync();
        else emitCanvasEvent("synced", null);
        return;
      }
      case "canvas:batch":
        if (Array.isArray(data.operations))
          data.operations.forEach(applyOperation);
        return;
      case "canvas:preview":
        showRemotePreview(Number(data.userId), data.preview);
        return;
      case "presence:leave":
        showRemotePreview(Number(data.userId), null);
        emitCanvasEvent("presence", data);
        return;
      case "presence:update":
        emitCanvasEvent("presence", data);
        return;
      case "room:access-denied":
        emitCanvasEvent("access-denied", {
          deleted: data.reason === "deleted",
        });
        return;
      case "chat:message":
      case "chat:result":
      case "chat:typing":
      case "chat:rejected":
        emitCanvasEvent("chat", data);
    }
  }

  // --------------------------------------------------
  // Live previews and cursors
  // --------------------------------------------------
  let previewSentAt = 0;
  let presenceSentAt = 0;
  let previewShared = false;

  function sharePreview(elements: CanvasElement[]) {
    if (!elements.length || elements.length > 60) return;
    const now = Date.now();
    if (now - previewSentAt < PREVIEW_INTERVAL_MS) return;
    previewSentAt = now;
    previewShared = true;
    collaboration.sendEphemeral({
      type: "canvas:preview",
      roomId,
      preview: {
        active: true,
        elements: elements.map((element) => {
          // Everyone already has the picture; only its position changes.
          if (element.type === "image") return { ...element, src: undefined };
          if (element.type === "freehand" && element.points.length > 800) {
            const stride = Math.ceil(element.points.length / 800);
            return {
              ...element,
              points: element.points.filter(
                (_, index, all) =>
                  index % stride === 0 || index === all.length - 1,
              ),
            };
          }
          return element;
        }),
      },
    });
  }

  /** Call after saving, so others never see the old position flash back. */
  function endSharedPreview() {
    if (!previewShared) return;
    previewShared = false;
    collaboration.sendEphemeral({
      type: "canvas:preview",
      roomId,
      preview: { active: false, elements: [] },
    });
  }

  function showRemotePreview(
    userId: number,
    preview: {
      active?: boolean;
      elements?: unknown[];
      draw?: unknown;
      speed?: unknown;
    } | null,
  ) {
    if (typeof preview?.draw === "string")
      expectTrace(preview.draw, preview.speed);
    const existing = remotePreviews.get(userId);
    if (existing) clearTimeout(existing.expires);
    remotePreviews.delete(userId);
    if (preview?.active && Array.isArray(preview.elements)) {
      const elements = preview.elements.filter(isRenderable).map((element) => {
        const saved = scene.get(element.id);
        return element.type === "image" && saved?.type === "image"
          ? { ...element, src: saved.src }
          : element;
      });
      remotePreviews.set(userId, {
        elements,
        // In case the closing message is lost with the sender's connection.
        expires: setTimeout(() => showRemotePreview(userId, null), 6000),
      });
    }
    scheduleRender();
  }

  function sharePresence(point: Point | null) {
    const now = Date.now();
    if (point && now - presenceSentAt < PREVIEW_INTERVAL_MS) return;
    presenceSentAt = now;
    collaboration.sendEphemeral({
      type: "presence:update",
      roomId,
      presence: point
        ? { x: point.x, y: point.y, active: true }
        : { active: false },
    });
  }

  // --------------------------------------------------
  // Camera
  // --------------------------------------------------
  let cameraFrame = 0;
  let zoomTarget: { zoom: number; x: number; y: number } | null = null;
  /** How much of the left side a panel covers. */
  let inset = 0;
  type View = { x: number; y: number; zoom: number };
  /** Set while the view is moved aside for a panel. */
  let shifted: { before: View; after: View; frame: number } | null = null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function stopCamera() {
    cancelAnimationFrame(cameraFrame);
    cameraFrame = 0;
    zoomTarget = null;
  }

  function clampZoom(zoom: number) {
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  }

  /** Eases toward a zoom level. Repeated calls extend the same motion. */
  function zoomTo(zoom: number, x: number, y: number) {
    const running = !!zoomTarget;
    if (!running) stopCamera();
    zoomTarget = { zoom: clampZoom(zoom), x, y };
    if (running) return;
    let before = performance.now() - 16;
    const step = () => {
      if (!zoomTarget) return;
      // By time and not by frame, so it is as fast on every screen.
      const now = performance.now();
      const share = 1 - Math.exp((before - now) / 47);
      before = now;
      const ratio = zoomTarget.zoom / camera.zoom;
      const done = Math.abs(ratio - 1) < 0.002 || reducedMotion.matches;
      camera.zoomAt(zoomTarget.x, zoomTarget.y, done ? ratio : ratio ** share);
      scheduleRender();
      if (done) stopCamera();
      else cameraFrame = requestAnimationFrame(step);
    };
    step();
  }

  function zoomBy(factor: number) {
    zoomTo(
      (zoomTarget?.zoom ?? camera.zoom) * factor,
      canvas.clientWidth / 2,
      canvas.clientHeight / 2,
    );
  }

  let moves = 0;
  function moveCamera(center: Point, zoom: number, animate = true) {
    stopCamera();
    moves += 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const from = {
      ...camera.screenToWorld(width / 2, height / 2),
      zoom: camera.zoom,
    };
    const started = performance.now();
    const duration = animate && !reducedMotion.matches ? 260 : 0;
    const step = () => {
      const t = duration
        ? Math.min(1, (performance.now() - started) / duration)
        : 1;
      const eased = 1 - (1 - t) ** 3;
      camera.zoom = from.zoom * (zoom / from.zoom) ** eased;
      camera.x =
        width / 2 - (from.x + (center.x - from.x) * eased) * camera.zoom;
      camera.y =
        height / 2 - (from.y + (center.y - from.y) * eased) * camera.zoom;
      scheduleRender();
      cameraFrame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    step();
  }

  function zoomToFit(selectionOnly = false, animate = true) {
    zoomToBounds(
      selectionOnly && selectedIds.length
        ? unionBounds(selectedElements().map(boundsOf))
        : scene.contentBounds(),
      selectionOnly ? 2 : 1,
      animate,
    );
  }

  function zoomToBounds(
    bounds: ReturnType<typeof unionBounds> | undefined,
    maxZoom: number,
    animate = true,
  ) {
    if (!bounds) {
      moveCamera({ x: 0, y: 0 }, 1, animate);
      return;
    }
    // Leaves room for the toolbars around the edge.
    const width = Math.max(120, canvas.clientWidth - inset - 160);
    const height = Math.max(120, canvas.clientHeight - 220);
    const zoom = clampZoom(
      Math.min(
        maxZoom,
        width / Math.max(1, bounds.maxX - bounds.minX),
        height / Math.max(1, bounds.maxY - bounds.minY),
      ),
    );
    moveCamera(
      {
        x: (bounds.minX + bounds.maxX) / 2 - inset / 2 / zoom,
        y: (bounds.minY + bounds.maxY) / 2,
      },
      zoom,
      animate,
    );
  }

  /** Moves what is in view out from under a panel on the left. */
  function shiftView() {
    const content = scene.contentBounds();
    const { clientWidth: width, clientHeight: height } = canvas;
    const view = camera.viewport(width, height);
    if (!content || !intersects(content, view)) return;
    const left = Math.max(content.minX, view.minX);
    const right = Math.min(content.maxX, view.maxX);
    const margin = 24;
    if (camera.worldToScreen(left, 0).x >= inset + margin) return;
    const zoom = clampZoom(
      Math.min(
        camera.zoom,
        (width - inset - margin * 2) / Math.max(1, right - left),
      ),
    );
    const before = { x: camera.x, y: camera.y, zoom: camera.zoom };
    const middle = (height / 2 - camera.y) / camera.zoom;
    const after = {
      x: inset + margin - left * zoom,
      y: height / 2 - middle * zoom,
      zoom,
    };
    showView(after);
    shifted = { before, after, frame: moves };
  }

  function showView({ x, y, zoom }: View) {
    moveCamera(
      {
        x: (canvas.clientWidth / 2 - x) / zoom,
        y: (canvas.clientHeight / 2 - y) / zoom,
      },
      zoom,
    );
  }

  /** Whether the view is still where the panel put it, or on its way there. */
  function isShifted() {
    if (!shifted) return false;
    if (cameraFrame && moves === shifted.frame) return true;
    const { x, y, zoom } = shifted.after;
    return (
      Math.abs(camera.x - x) < 1 &&
      Math.abs(camera.y - y) < 1 &&
      Math.abs(camera.zoom / zoom - 1) < 0.001
    );
  }

  /** Tells the canvas that a panel covers its left side, or 0 for none. */
  function setInset(left: number, shift: boolean) {
    if (left === inset) return;
    inset = left;
    if (left) {
      if (shift) shiftView();
      return;
    }
    // Someone who moved the view meanwhile keeps it.
    if (shifted && isShifted()) showView(shifted.before);
    shifted = null;
  }

  function setViewportCenter(x: number, y: number) {
    moveCamera({ x, y }, camera.zoom, false);
  }

  let saveViewTimer: ReturnType<typeof setTimeout> | undefined;
  function saveView() {
    clearTimeout(saveViewTimer);
    try {
      // The panel is closed the next time, so its shift is not remembered.
      const { x, y, zoom } = shifted && isShifted() ? shifted.before : camera;
      localStorage.setItem(viewKey, JSON.stringify({ x, y, zoom }));
    } catch {
      // Storage can be full or blocked; the view just is not remembered.
    }
  }
  function saveViewSoon() {
    clearTimeout(saveViewTimer);
    saveViewTimer = setTimeout(saveView, 500);
  }

  function restoreView() {
    try {
      const saved = JSON.parse(localStorage.getItem(viewKey) ?? "null");
      if ([saved?.x, saved?.y, saved?.zoom].every(Number.isFinite)) {
        camera.x = saved.x;
        camera.y = saved.y;
        camera.zoom = clampZoom(saved.zoom);
        const content = scene.contentBounds();
        const view = camera.viewport(canvas.clientWidth, canvas.clientHeight);
        if (!content || intersects(content, view)) return;
      }
    } catch {
      // Fall through to showing everything.
    }
    zoomToFit(false, false);
  }

  function handleWheel(event: WheelEvent) {
    event.preventDefault();
    const unit =
      event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? canvas.clientHeight
          : 1;
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    if (event.ctrlKey || event.metaKey) {
      const { x, y } = toScreen(event);
      if (Math.abs(dy) >= 40)
        // A mouse wheel notch: one fixed, eased step.
        zoomTo(
          (zoomTarget?.zoom ?? camera.zoom) * (dy > 0 ? 1 / 1.2 : 1.2),
          x,
          y,
        );
      else {
        // A trackpad pinch already arrives smoothly.
        stopCamera();
        camera.zoomAt(x, y, Math.exp(-dy * 0.01));
      }
    } else {
      stopCamera();
      if (event.shiftKey && !dx) camera.pan(-dy, 0);
      else camera.pan(-dx, -dy);
    }
    scheduleRender();
  }

  // Safari reports trackpad pinches through its own gesture events.
  let safariZoom = 1;
  function handleGestureStart(event: Event) {
    event.preventDefault();
    stopCamera();
    safariZoom = camera.zoom;
  }
  function handleGestureChange(event: Event) {
    event.preventDefault();
    // On touch screens the pointer events below handle pinching.
    if (touches.size) return;
    const { scale, clientX, clientY } = event as Event & {
      scale: number;
      clientX: number;
      clientY: number;
    };
    const { x, y } = toScreen({ clientX, clientY });
    camera.zoomAt(x, y, (safariZoom * scale) / camera.zoom);
    scheduleRender();
  }

  // --------------------------------------------------
  // Elements
  // --------------------------------------------------
  function toScreen(event: { clientX: number; clientY: number }): Point {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function toWorld(event: { clientX: number; clientY: number }): Point {
    const { x, y } = toScreen(event);
    return camera.screenToWorld(x, y);
  }

  function viewCenter(): Point {
    return camera.screenToWorld(
      (inset + canvas.clientWidth) / 2,
      canvas.clientHeight / 2,
    );
  }

  function selectedElements() {
    return selectedIds
      .map((id) => scene.get(id))
      .filter((element): element is CanvasElement => !!element);
  }

  function select(ids: Iterable<string>) {
    isReading = false;
    selectedIds = [...new Set(ids)];
    scheduleRender();
  }

  function setMode(mode: DrawingMode) {
    if (readOnly && mode !== "select" && mode !== "hand") return;
    cancelGesture();
    textEditor.commit();
    modeRef.current = mode;
    hoverTarget(lastPointer);
    if (mode !== "select" && mode !== "hand") select([]);
    updateCursor();
    emitCanvasEvent("tool-change", mode);
    scheduleRender();
  }

  /** Style for a new element, leaving out what does not apply to its type. */
  function newStyle(type: CanvasElement["type"]) {
    const style = { ...DEFAULT_STYLE, ...styleRef.current };
    return {
      strokeColor: style.strokeColor,
      ...(type === "text"
        ? { fontSize: style.fontSize }
        : { strokeWidth: style.strokeWidth }),
      ...(style.opacity < 1 ? { opacity: style.opacity } : {}),
      ...(style.strokeStyle !== "solid" &&
      type !== "text" &&
      type !== "freehand"
        ? { strokeStyle: style.strokeStyle }
        : {}),
      ...(style.fillColor && ["rectangle", "circle", "triangle"].includes(type)
        ? { fillColor: style.fillColor }
        : {}),
    };
  }

  /** Adds elements on top, saves them and optionally selects them. */
  function insert(
    label: string,
    elements: CanvasElement[],
    {
      selectAfter = true,
      replaces = [],
    }: { selectAfter?: boolean; replaces?: readonly string[] } = {},
  ) {
    const top = scene.nextTopOrder();
    const changes = elements.map((element, index): ElementChange => ({
      id: element.id,
      before: null,
      after: { ...element, order: top + index },
    }));
    const removed = replaces.flatMap((id): ElementChange[] => {
      const before = scene.get(id);
      return before ? [{ id, before, after: null }] : [];
    });
    if (!commit(label, [...removed, ...changes])) return false;
    if (selectAfter) select(changes.map((change) => change.id));
    return true;
  }

  function attachOptions() {
    return { tolerance: 14 / camera.zoom, disabled: modifiers.command };
  }

  /**
   * Connectors moved without any of their shapes: arrows attach to whatever
   * their ends are on now, and the curved lines of diagrams let go.
   */
  function settleConnector(
    element: CanvasElement,
    moving: { has(id: string): boolean; size: number },
    snap = true,
  ) {
    const shapes = attachedTo(element);
    if (shapes.some((id) => moving.has(id))) return element;
    if (element.type === "arrow" && (shapes.length || moving.size === 1))
      return attachArrow(element, scene, { ...attachOptions(), snap });
    return detach(element);
  }

  function buildShape(draw: Extract<Gesture, { kind: "draw" }>) {
    let { start, current: end } = draw;
    const { mode } = draw;
    if (mode === "line" || mode === "arrow") {
      if (modifiers.shift) end = snapAngle(start, end);
      const line = {
        ...newStyle(mode),
        id: "",
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
      };
      // Plain lines are for sketching, so only arrows attach to shapes.
      return mode === "arrow"
        ? attachArrow({ ...line, type: "arrow" }, scene, attachOptions())
        : ({ ...line, type: "line" } satisfies CanvasElement);
    }
    if (modifiers.shift) {
      const size = Math.max(
        Math.abs(end.x - start.x),
        Math.abs(end.y - start.y),
      );
      end = {
        x: start.x + (end.x < start.x ? -size : size),
        y: start.y + (end.y < start.y ? -size : size),
      };
    }
    if (modifiers.alt)
      start = { x: start.x * 2 - end.x, y: start.y * 2 - end.y };
    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (mode === "rect")
      return {
        ...newStyle("rectangle"),
        id: "",
        type: "rectangle",
        x,
        y,
        width,
        height,
      } satisfies CanvasElement;
    if (mode === "circle")
      return {
        ...newStyle("circle"),
        id: "",
        type: "circle",
        x: x + width / 2,
        y: y + height / 2,
        radiusX: width / 2,
        radiusY: height / 2,
      } satisfies CanvasElement;
    return {
      ...newStyle("triangle"),
      id: "",
      type: "triangle",
      x1: x + width / 2,
      y1: y,
      x2: x + width,
      y2: y + height,
      x3: x,
      y3: y + height,
    } satisfies CanvasElement;
  }

  // --------------------------------------------------
  // Text
  // --------------------------------------------------
  function textColor(element: TextElement) {
    const shown = isLight(settingsRef.current.background.color)
      ? onLightBackground(element)
      : element;
    return shown.fillColor ?? shown.strokeColor ?? "#fff";
  }

  const textEditor = new TextEditor(canvas, camera, (element, content) => {
    const existing = scene.get(element.id);
    if (existing) {
      if (!content)
        commit("Delete text", [
          { id: element.id, before: existing, after: null },
        ]);
      else if (content !== element.content)
        commit("Edit text", [
          {
            id: element.id,
            before: existing,
            after: { ...(existing as TextElement), content },
          },
        ]);
    } else if (content) insert("Add text", [{ ...element, content }]);
    scheduleRender();
  });

  function editText(element: TextElement) {
    if (readOnly) return;
    select([element.id]);
    textEditor.open(element, textColor(element));
    renderer.invalidateScene();
    scheduleRender();
  }

  function startText(point: Point) {
    const { fontSize } = styleRef.current;
    const element: TextElement = {
      ...newStyle("text"),
      id: crypto.randomUUID(),
      type: "text",
      x: point.x,
      // The click lands in the middle of the first line.
      y: point.y + fontSize * 0.35,
      content: "",
    };
    textEditor.open(element, textColor(element));
    if (!settingsRef.current.keepTool) {
      modeRef.current = "select";
      emitCanvasEvent("tool-change", "select");
      updateCursor();
    }
    scheduleRender();
  }

  // --------------------------------------------------
  // Pointer input
  // --------------------------------------------------
  function toolPoint(event: PointerEvent): ToolPoint {
    return {
      ...toWorld(event),
      pressure:
        event.pointerType === "mouse"
          ? 0.5
          : Math.max(0.05, event.pressure || 0.5),
      time: event.timeStamp,
    };
  }

  function handlePointerDown(event: PointerEvent) {
    const point = toWorld(event);
    lastPointer = point;
    modifiers.shift = event.shiftKey;
    modifiers.alt = event.altKey;
    modifiers.command = event.metaKey || event.ctrlKey;
    hoveredTarget = null;
    if (document.activeElement instanceof HTMLElement && !textEditor.editingId)
      document.activeElement.blur();

    if (event.pointerType === "touch") {
      touches.set(event.pointerId, toScreen(event));
      canvas.setPointerCapture(event.pointerId);
      if (touches.size === 2) {
        // The first finger was the start of a pinch, not a stroke.
        cancelGesture();
        stopCamera();
        gesture = { kind: "pinch" };
        return;
      }
      if (touches.size > 2) return;
    } else if (event.pointerType === "pen") penSeen = true;
    if (gesture) return;
    if (textEditor.commit()) return;
    // The first click only completes a plot that is still being drawn.
    if (event.button === 0 && skipTraces()) return;
    flushLiveEdit();
    canvas.setPointerCapture(event.pointerId);

    const mode = modeRef.current;
    const screen = toScreen(event);
    if (
      event.button === 1 ||
      event.button === 2 ||
      (event.button === 0 &&
        (spaceDown ||
          mode === "hand" ||
          // With a stylus in use, a finger or palm only moves the canvas.
          (penSeen && event.pointerType === "touch")))
    ) {
      event.preventDefault();
      stopCamera();
      gesture = {
        kind: "pan",
        last: screen,
        origin: screen,
        moved: false,
        button: event.button,
      };
    } else if (event.button !== 0) return;
    else if (mode === "select" && overMathPreview(point))
      gesture = { kind: "place-plot", last: point };
    else if (mode === "select" || readOnly) startSelect(event, point);
    else if (mode === "freehand") {
      freehand.clear();
      freehand.add(toolPoint(event), event.pointerType);
      gesture = { kind: "freehand" };
    } else if (mode === "eraser" || mode === "precision-eraser") {
      gesture = {
        kind: "erase",
        path: [point],
        hits: new Set(),
        precise: mode === "precision-eraser",
      };
      const top = eraseHits([point]).at(-1);
      if (top) gesture.hits.add(top.id);
    } else if (mode === "text") gesture = { kind: "text" };
    else if (SHAPE_MODES.includes(mode))
      gesture = {
        kind: "draw",
        mode: mode as ShapeMode,
        start: point,
        current: point,
      };
    updateCursor(event);
    scheduleRender();
  }

  function overMathPreview({ x, y }: Point) {
    if (!mathPreview) return false;
    const reach = 10 / camera.zoom;
    const { minX, minY, maxX, maxY } = boundsOf(mathPreview);
    return (
      x > minX - reach &&
      x < maxX + reach &&
      y > minY - reach &&
      y < maxY + reach
    );
  }

  function hitAt(point: Point, touch: boolean) {
    return scene.hit(point.x, point.y, (touch ? 14 : 6) / camera.zoom);
  }

  function withGroup(ids: Iterable<string>) {
    const groups = new Set<string>();
    const result = new Set(ids);
    for (const id of result) {
      const groupId = scene.get(id)?.groupId;
      if (groupId) groups.add(groupId);
    }
    if (groups.size)
      for (const element of scene.all())
        if (element.groupId && groups.has(element.groupId))
          result.add(element.id);
    return [...result];
  }

  function startSelect(event: PointerEvent, point: Point) {
    const touch = event.pointerType === "touch";
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const frame = selectionFrame(selectedElements());
    const handle =
      frame && !readOnly
        ? hitFrameHandle(frame, point, camera.zoom, touch)
        : null;
    if (handle) {
      startTransform(
        handle === "rotate"
          ? "rotate"
          : handle === "start" || handle === "end"
            ? "endpoint"
            : handle === "middle"
              ? "bend"
              : "resize",
        point,
        handle,
      );
      return;
    }
    const hit = hitAt(point, touch);
    if (hit) {
      const alreadySelected = selectedIds.includes(hit.id);
      const ids = withGroup([hit.id]);
      if (additive) {
        select(
          alreadySelected
            ? selectedIds.filter((id) => !ids.includes(id))
            : [...selectedIds, ...ids],
        );
        if (alreadySelected) return;
      } else if (!alreadySelected) select(ids);
      startTransform("move", point, null, alreadySelected ? ids : null);
    } else if (frame && !additive && frameContains(frame, point))
      // Hollow shapes can be dragged by their inside once they are selected.
      startTransform("move", point, null, []);
    else {
      gesture = {
        kind: "marquee",
        start: point,
        current: point,
        base: additive ? selectedIds : [],
      };
      if (!additive) select([]);
    }
  }

  function startTransform(
    action: Transform["action"],
    start: Point,
    handle: SelectionHandle | null,
    clickSelection: string[] | null = null,
  ) {
    const elements = selectedElements();
    const frame = selectionFrame(elements);
    if (!frame) return;
    const duplicate = action === "move" && modifiers.alt && !readOnly;
    const originals = new Map<string, CanvasElement>();
    for (const element of duplicate ? copyElements(elements) : elements)
      originals.set(element.id, element);
    gesture = {
      kind: "transform",
      action,
      handle,
      start,
      frame,
      originals,
      duplicate,
      moved: false,
      clickSelection,
    };
  }

  function updateTransform(transform: Transform, point: Point) {
    if (readOnly) return;
    const { action, start, frame, originals, handle } = transform;
    let dx = point.x - start.x;
    let dy = point.y - start.y;
    if (!transform.moved) {
      // A slightly shaky click must not nudge the element.
      if (Math.hypot(dx, dy) * camera.zoom < 3) return;
      transform.moved = true;
      if (transform.duplicate) select(originals.keys());
    }
    let update: (element: CanvasElement) => CanvasElement;
    if (action === "move") {
      if (modifiers.shift) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      update = (element) => translateElement(element, dx, dy);
    } else if (action === "resize") {
      const elements = [...originals.values()];
      const fixedRatio = elements.some(({ type }) =>
        ["text", "mathematical"].includes(type),
      );
      const images = elements.every(({ type }) => type === "image");
      const target = resizeFrame(frame, handle!, start, point, {
        proportional: fixedRatio || modifiers.shift !== images,
        fromCenter: modifiers.alt,
        minSize: 4 / camera.zoom,
      });
      update = (element) => resizeInFrame(element, frame, target);
    } else if (action === "rotate") {
      const angleOf = (p: Point) =>
        Math.atan2(p.y - frame.center.y, p.x - frame.center.x);
      let angle = angleOf(point) - angleOf(start);
      if (modifiers.shift) {
        const step = Math.PI / 12;
        angle =
          Math.round((frame.rotation + angle) / step) * step - frame.rotation;
      }
      update = (element) => rotateElement(element, frame.center, angle);
    } else if (action === "bend") {
      const tolerance = 5 / camera.zoom;
      update = (element) =>
        element.type === "line" || element.type === "arrow"
          ? bendLine(element, point, scene, tolerance)
          : element;
    } else {
      const end = handle as "start" | "end";
      const anchor = frame.endpoints![end === "start" ? 1 : 0];
      const target = modifiers.shift ? snapAngle(anchor, point) : point;
      update = (element) => {
        const moved = moveEndpoint(element, end, target);
        return moved.type === "arrow"
          ? attachArrow(moved, scene, {
              ...attachOptions(),
              keep: end === "start" ? "end" : "start",
            })
          : moved;
      };
    }
    const results = new Map<string, CanvasElement>();
    for (const [id, element] of originals)
      results.set(
        id,
        action === "endpoint" || action === "bend"
          ? update(element)
          : settleConnector(update(element), originals),
      );
    transformPreviews.clear();
    for (const [id, element] of withConnections(scene, results))
      if (element) transformPreviews.set(id, element);
    sharePreview([...transformPreviews.values()]);
  }

  function finishTransform(transform: Transform) {
    // Saving works out again what follows along.
    const results = [...transformPreviews.values()].filter(({ id }) =>
      transform.originals.has(id),
    );
    transformPreviews.clear();
    if (!transform.moved) {
      if (transform.clickSelection) select(transform.clickSelection);
      const [only, ...others] = selectedElements();
      plotClicked =
        transform.action === "move" &&
        !readOnly &&
        !others.length &&
        only?.type === "mathematical";
      return;
    }
    if (transform.duplicate) insert("Duplicate", results);
    else
      commit(
        transform.action,
        results
          // Someone else may have deleted an element during the drag.
          .filter((after) => scene.get(after.id))
          .map((after) => ({
            id: after.id,
            before: transform.originals.get(after.id)!,
            after,
          })),
      );
  }

  function updateMarquee(marquee: Extract<Gesture, { kind: "marquee" }>) {
    const { start, current, base } = marquee;
    const area = {
      minX: Math.min(start.x, current.x),
      minY: Math.min(start.y, current.y),
      maxX: Math.max(start.x, current.x),
      maxY: Math.max(start.y, current.y),
    };
    select([
      ...base,
      ...withGroup(scene.query(area).map((element) => element.id)),
    ]);
  }

  function handlePointerMove(event: PointerEvent) {
    const point = toWorld(event);
    lastPointer = point;
    modifiers.shift = event.shiftKey;
    modifiers.alt = event.altKey;
    modifiers.command = event.metaKey || event.ctrlKey;
    if (event.pointerType !== "touch" || touches.size === 1)
      sharePresence(point);

    if (gesture?.kind === "pinch") {
      const previous = touches.get(event.pointerId);
      if (!previous || touches.size < 2) return;
      const next = toScreen(event);
      const other = [...touches].find(([id]) => id !== event.pointerId)![1];
      touches.set(event.pointerId, next);
      camera.pan((next.x - previous.x) / 2, (next.y - previous.y) / 2);
      const distance = (p: Point) =>
        Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      camera.zoomAt(
        (next.x + other.x) / 2,
        (next.y + other.y) / 2,
        distance(next) / distance(previous),
      );
      scheduleRender();
      return;
    }
    if (touches.has(event.pointerId))
      touches.set(event.pointerId, toScreen(event));
    if (!gesture) {
      if (event.pointerType !== "touch") hoverTarget(point);
      updateCursor(event);
      return;
    }
    updateGesture(event, point);
  }

  function hoverTarget(point: Point | null) {
    const { tolerance, disabled } = attachOptions();
    const target =
      point && !disabled && !readOnly && modeRef.current === "arrow"
        ? (attachmentTarget(scene, point, tolerance)?.id ?? null)
        : null;
    if (target === hoveredTarget) return;
    hoveredTarget = target;
    scheduleRender();
  }

  function updateGesture(event: PointerEvent, point: Point) {
    switch (gesture?.kind) {
      case "pan": {
        const screen = toScreen(event);
        if (
          !gesture.moved &&
          Math.hypot(screen.x - gesture.origin.x, screen.y - gesture.origin.y) <
            4
        )
          return;
        gesture.moved = true;
        camera.pan(screen.x - gesture.last.x, screen.y - gesture.last.y);
        gesture.last = screen;
        break;
      }
      case "freehand": {
        const samples = event.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length ? samples : [event])
          freehand.add(toolPoint(sample), sample.pointerType);
        sharePreview([currentDrawing()!]);
        break;
      }
      case "draw": {
        gesture.current = point;
        const shape = currentDrawing();
        if (shape) sharePreview([shape]);
        break;
      }
      case "erase": {
        const last = gesture.path.at(-1)!;
        if (Math.hypot(point.x - last.x, point.y - last.y) * camera.zoom < 2)
          return;
        for (const element of eraseHits([last, point]))
          gesture.hits.add(element.id);
        gesture.path.push(point);
        break;
      }
      case "place-plot":
        if (mathPreviewAt) {
          mathPreviewAt = {
            x: mathPreviewAt.x + point.x - gesture.last.x,
            y: mathPreviewAt.y + point.y - gesture.last.y,
          };
          gesture.last = point;
          refreshMathPreview();
        }
        break;
      case "marquee":
        gesture.current = point;
        updateMarquee(gesture);
        break;
      case "transform":
        updateTransform(gesture, point);
        break;
    }
    scheduleRender();
  }

  function handlePointerUp(event: PointerEvent) {
    touches.delete(event.pointerId);
    if (gesture?.kind === "pinch") {
      if (!touches.size) gesture = null;
      return;
    }
    if (!gesture) return;
    const finished = gesture;
    const point = toWorld(event);
    if (finished.kind === "freehand") {
      freehand.finish(toolPoint(event));
      const points = freehand.getPoints();
      gesture = null;
      insert(
        "Draw",
        [
          {
            ...newStyle("freehand"),
            id: crypto.randomUUID(),
            type: "freehand",
            points,
          },
        ],
        // The pencil stays on: a drawing or a word takes many strokes.
        { selectAfter: false },
      );
      freehand.clear();
    } else if (finished.kind === "draw") {
      finished.current = point;
      const shape = buildShape(finished);
      gesture = null;
      const { start } = finished;
      const size =
        Math.hypot(point.x - start.x, point.y - start.y) * camera.zoom;
      // A plain click would otherwise leave an invisible zero-size shape.
      if (size >= 4) {
        const keepTool = settingsRef.current.keepTool;
        insert("Draw shape", [{ ...shape, id: crypto.randomUUID() }], {
          selectAfter: !keepTool,
        });
        if (!keepTool) setMode("select");
      }
    } else if (finished.kind === "erase") {
      gesture = null;
      erase(finished);
    } else if (finished.kind === "transform") {
      gesture = null;
      finishTransform(finished);
    } else if (finished.kind === "text") {
      gesture = null;
      const hit = hitAt(point, event.pointerType === "touch");
      if (hit?.type === "text") editText(hit);
      else startText(point);
    } else {
      gesture = null;
      if (finished.kind === "pan" && finished.button === 2 && !finished.moved)
        openContextMenu(event, point);
    }
    endSharedPreview();
    updateCursor(event);
    scheduleRender();
  }

  function openContextMenu(event: PointerEvent, point: Point) {
    const hit = hitAt(point, false);
    const frame = selectionFrame(selectedElements());
    if (hit) {
      if (!selectedIds.includes(hit.id)) select(withGroup([hit.id]));
    } else if (!frame || !frameContains(frame, point)) select([]);
    emitCanvasEvent("context-menu", { x: event.clientX, y: event.clientY });
  }

  function cancelGesture() {
    if (!gesture) return;
    gesture = null;
    freehand.clear();
    transformPreviews.clear();
    selectedIds = selectedIds.filter((id) => scene.get(id));
    endSharedPreview();
    updateCursor();
    scheduleRender();
  }

  function handlePointerCancel(event: PointerEvent) {
    touches.delete(event.pointerId);
    if (gesture?.kind !== "pinch" || !touches.size) cancelGesture();
  }

  function handlePointerLeave() {
    lastPointer = null;
    hoverTarget(null);
    if (!gesture) sharePresence(null);
  }

  function handleDoubleClick(event: MouseEvent) {
    if (modeRef.current !== "select" || readOnly) return;
    const point = toWorld(event);
    const [only, ...others] = selectedElements();
    if (
      only &&
      !others.length &&
      (only.type === "line" || only.type === "arrow")
    ) {
      const frame = selectionFrame([only])!;
      if (hitFrameHandle(frame, point, camera.zoom) === "middle") {
        if (only.bend)
          commit("Straighten", [
            {
              id: only.id,
              before: only,
              after: bendLine(only, point, scene, Infinity),
            },
          ]);
        return;
      }
    }
    const hit = hitAt(point, false);
    if (hit?.type === "text") editText(hit);
    // Reaches a single element inside a group.
    else if (hit) select([hit.id]);
    else startText(point);
  }

  const RESIZE_CURSORS = [
    "ew-resize",
    "nwse-resize",
    "ns-resize",
    "nesw-resize",
  ];
  const HANDLE_ANGLE: Partial<Record<SelectionHandle, number>> = {
    e: 0,
    w: 0,
    se: 1,
    nw: 1,
    s: 2,
    n: 2,
    sw: 3,
    ne: 3,
  };

  function eraserCursor() {
    const size = Math.max(6, Math.min(120, settingsRef.current.eraserSize));
    const box = size + 2;
    const ink = isLight(settingsRef.current.background.color)
      ? "black"
      : "white";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}"><circle cx="${box / 2}" cy="${box / 2}" r="${size / 2}" fill="${ink}" fill-opacity=".14" stroke="${ink}" stroke-width="1.2"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${box / 2} ${box / 2}, crosshair`;
  }

  function updateCursor(event?: PointerEvent) {
    const mode = modeRef.current;
    let cursor: string = OWN_CURSORS.cross;
    if (gesture?.kind === "pan") cursor = "grabbing";
    else if (spaceDown || mode === "hand") cursor = "grab";
    else if (gesture?.kind === "transform" && gesture.action === "move")
      cursor = gesture.duplicate ? "copy" : OWN_CURSORS.arrow;
    else if (gesture?.kind === "place-plot") cursor = OWN_CURSORS.arrow;
    else if (gesture?.kind === "transform") return;
    else if (mode === "eraser" || mode === "precision-eraser")
      cursor = eraserCursor();
    else if (mode === "text") cursor = OWN_CURSORS.text;
    else if (mode === "select") {
      cursor = OWN_CURSORS.arrow;
      if (event && lastPointer) {
        const frame = selectionFrame(selectedElements());
        const handle =
          frame && !readOnly
            ? hitFrameHandle(frame, lastPointer, camera.zoom)
            : null;
        if (handle === "rotate") cursor = "grab";
        else if (handle === "start" || handle === "end")
          cursor = OWN_CURSORS.cross;
        else if (handle === "middle") cursor = "pointer";
        else if (handle) {
          const turns = Math.round(frame!.rotation / (Math.PI / 4));
          cursor =
            RESIZE_CURSORS[(((HANDLE_ANGLE[handle]! + turns) % 4) + 4) % 4]!;
        }
      }
    }
    canvas.style.cursor = cursor;
  }

  // --------------------------------------------------
  // Erasing
  // --------------------------------------------------
  function eraserRadius() {
    return settingsRef.current.eraserSize / 2 / camera.zoom;
  }

  function eraseHits(path: Point[]) {
    const radius = eraserRadius();
    const area = unionBounds(
      path.map(({ x, y }) => ({
        minX: x - radius,
        minY: y - radius,
        maxX: x + radius,
        maxY: y + radius,
      })),
    )!;
    return scene
      .query(area)
      .filter((element) => sweptIntersects(element, path, radius));
  }

  function erase({ path, hits, precise }: Extract<Gesture, { kind: "erase" }>) {
    const changes: ElementChange[] = [];
    for (const id of hits) {
      const element = scene.get(id);
      if (!element) continue;
      const pieces = precise ? cutElement(element, path, eraserRadius()) : [];
      // Text, images and filled shapes have no outline to cut.
      if (!pieces) continue;
      changes.push({ id, before: element, after: null });
      for (const piece of pieces) {
        const pieceId = crypto.randomUUID();
        changes.push({
          id: pieceId,
          before: null,
          after: {
            ...detach(piece),
            id: pieceId,
            order: scene.orderOf(id),
          },
        });
      }
    }
    commit("Erase", changes);
  }

  // --------------------------------------------------
  // Commands
  // --------------------------------------------------
  function copyElements(elements: CanvasElement[]) {
    const groups = new Map<string, string>();
    return withNewIds(elements).map((element): CanvasElement => {
      const { groupId } = element;
      if (!groupId) return element;
      if (!groups.has(groupId)) groups.set(groupId, crypto.randomUUID());
      return { ...element, groupId: groups.get(groupId)! };
    });
  }

  /** Selected elements from back to front, so copies keep their stacking. */
  function selectedInOrder() {
    const ids = new Set(selectedIds);
    return scene.all().filter((element) => ids.has(element.id));
  }

  function duplicateSelection() {
    const offset = 20 / camera.zoom;
    insert(
      "Duplicate",
      copyElements(selectedInOrder()).map((element) =>
        translateElement(element, offset, offset),
      ),
    );
  }

  /** Pastes centered on the pointer, or on the view when it is elsewhere. */
  function pasteElements(elements: CanvasElement[]) {
    const bounds = unionBounds(elements.map(boundsOf));
    if (!bounds || readOnly) return;
    const target = lastPointer ?? viewCenter();
    const dx = target.x - (bounds.minX + bounds.maxX) / 2;
    const dy = target.y - (bounds.minY + bounds.maxY) / 2;
    if (modeRef.current !== "select") setMode("select");
    insert(
      "Paste",
      copyElements(elements).map((element) =>
        translateElement(element, dx, dy),
      ),
    );
  }

  function deleteSelection() {
    commit(
      "Delete",
      selectedElements().map((element) => ({
        id: element.id,
        before: element,
        after: null,
      })),
    );
  }

  function changeGroup(ungroup: boolean) {
    const elements = selectedElements();
    if (!ungroup && elements.length < 2) return;
    const groupId = crypto.randomUUID();
    commit(
      ungroup ? "Ungroup" : "Group",
      elements
        .filter((element) => !ungroup || element.groupId)
        .map((before) => {
          const after = { ...before };
          if (ungroup) delete after.groupId;
          else after.groupId = groupId;
          return { id: before.id, before, after };
        }),
    );
  }

  function reorderSelection(
    direction: "front" | "back" | "forward" | "backward",
  ) {
    const ordered = scene.all();
    const selected = new Set(selectedIds);
    const moving = ordered.filter((element) => selected.has(element.id));
    const others = ordered.filter((element) => !selected.has(element.id));
    if (!moving.length || !others.length) return;
    // Position in `others` that the selection should land in front of.
    let slot: number;
    if (direction === "front") slot = others.length;
    else if (direction === "back") slot = 0;
    else {
      const edge = direction === "forward" ? moving.at(-1)! : moving[0]!;
      const below = others.filter(
        (element) => ordered.indexOf(element) < ordered.indexOf(edge),
      ).length;
      slot = Math.max(
        0,
        Math.min(others.length, below + (direction === "forward" ? 1 : -1)),
      );
    }
    const low = slot > 0 ? scene.orderOf(others[slot - 1]!.id) : null;
    const high = slot < others.length ? scene.orderOf(others[slot]!.id) : null;
    const from = low ?? high! - moving.length - 1;
    const to = high ?? low! + moving.length + 1;
    const step = (to - from) / (moving.length + 1);
    let next: Array<[CanvasElement, number]>;
    if (step > 1e-6)
      // Only the moved elements change, however large the drawing is.
      next = moving.map((element, index) => [
        element,
        from + step * (index + 1),
      ]);
    else
      next = [...others.slice(0, slot), ...moving, ...others.slice(slot)].map(
        (element, index) => [element, index],
      );
    commit(
      "Layer order",
      next
        .filter(([element, order]) => element.order !== order)
        .map(([before, order]) => ({
          id: before.id,
          before,
          after: { ...before, order },
        })),
    );
  }

  function editSelectionStyle(style: Partial<CanvasStyle>) {
    refreshMathPreview();
    commitLive("Style", selectedIds, (element) => {
      if (element.type === "eraser" || element.type === "image")
        return style.opacity === undefined
          ? element
          : { ...element, opacity: style.opacity };
      const { fontSize, fillColor, strokeColor, ...rest } = style;
      if (element.type === "text") {
        const next: TextElement = { ...element };
        if (rest.opacity !== undefined) next.opacity = rest.opacity;
        if (fontSize !== undefined) next.fontSize = fontSize;
        // Imported text may be colored by its fill instead.
        if (strokeColor !== undefined)
          next[element.fillColor ? "fillColor" : "strokeColor"] = strokeColor;
        return next;
      }
      const next = { ...element, ...rest };
      if (strokeColor !== undefined) next.strokeColor = strokeColor;
      if (fillColor) next.fillColor = fillColor;
      else if (fillColor === null) delete next.fillColor;
      return next;
    });
  }

  function clearCanvas() {
    cancelGesture();
    return commit(
      "Clear canvas",
      scene
        .all()
        .map((element) => ({ id: element.id, before: element, after: null })),
      { clear: true },
    );
  }

  function runCanvasCommand(command: CanvasCommand) {
    cancelGesture();
    switch (command) {
      case "undo":
      case "redo":
        return performHistory(command);
      case "group":
      case "ungroup":
        return changeGroup(command === "ungroup");
      case "delete":
        return deleteSelection();
      case "duplicate":
        return duplicateSelection();
      case "copy":
      case "cut":
        copyFromMenu();
        if (command === "cut") deleteSelection();
        return;
      case "paste":
        return pasteElements(clipboard);
      case "select-all":
        if (modeRef.current !== "select") setMode("select");
        return select(scene.all().map((element) => element.id));
      default:
        return reorderSelection(command);
    }
  }

  // --------------------------------------------------
  // Clipboard and files
  // --------------------------------------------------
  /** Copies without the keyboard, in the same two forms. */
  function copyFromMenu() {
    clipboard = selectedInOrder();
    let copied = false;
    const write = (event: ClipboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.clipboardData) return;
      writeShapes(event.clipboardData, clipboard);
      copied = true;
    };
    window.addEventListener("copy", write, true);
    // The newer way to copy cannot be relied on to keep the shapes.
    document.execCommand("copy");
    window.removeEventListener("copy", write, true);
    if (!copied)
      void navigator.clipboard
        ?.writeText(textOf(clipboard))
        .catch(() => undefined);
  }

  function handleCopy(event: ClipboardEvent) {
    if (isTypingTarget(event.target) || isOverlayOpen() || !selectedIds.length)
      return;
    // Leaves text the person highlighted in a panel to the browser.
    if (isReading || window.getSelection()?.toString()) return;
    event.preventDefault();
    clipboard = selectedInOrder();
    if (event.clipboardData) writeShapes(event.clipboardData, clipboard);
    if (event.type === "cut") deleteSelection();
  }

  function handlePaste(event: ClipboardEvent) {
    if (isTypingTarget(event.target) || isOverlayOpen() || readOnly) return;
    event.preventDefault();
    const files = [...(event.clipboardData?.files ?? [])];
    if (files.length) return void insertFiles(files);
    const shapes = readShapes(event.clipboardData) as CanvasElement[] | null;
    if (shapes) return pasteElements(shapes.filter(isRenderable));
    const text = event.clipboardData?.getData("text/plain").trim() ?? "";
    // Without its shapes, a copy from the menu is only known by its words.
    if (!text || (clipboard.length && text === textOf(clipboard)))
      return pasteElements(clipboard);
    if (/^(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)) {
      try {
        importSvg(text);
        return;
      } catch (error) {
        emitCanvasEvent(
          "error",
          error instanceof Error
            ? error.message
            : "That SVG could not be read.",
        );
        return;
      }
    }
    pasteElements([
      {
        ...newStyle("text"),
        id: "",
        type: "text",
        x: 0,
        y: 0,
        content: text.slice(0, 5000),
      },
    ]);
  }

  /** Imports SVG markup in the middle of the view. Returns any warnings. */
  function importSvg(source: string) {
    const { elements, warnings } = compileSvg(source);
    if (!elements.length) throw new Error("This SVG has nothing to import.");
    if (!insert("Import SVG", asGroup(prepareGeneratedElements(elements))))
      throw new Error("The SVG could not be saved.");
    if (modeRef.current !== "select") {
      const imported = selectedIds;
      setMode("select");
      select(imported);
    }
    return { count: elements.length, warnings };
  }

  /** Pictures are stored inside the drawing, so they are scaled down first. */
  async function readImage(file: File) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const ratio = Math.min(
        1,
        1400 / Math.max(image.naturalWidth, image.naturalHeight),
      );
      const surface = document.createElement("canvas");
      surface.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      surface.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      surface
        .getContext("2d")!
        .drawImage(image, 0, 0, surface.width, surface.height);
      return {
        // Browsers without WebP encoding fall back to PNG here.
        src: surface.toDataURL("image/webp", 0.86),
        width: surface.width,
        height: surface.height,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function insertFiles(files: File[], at?: Point) {
    if (readOnly) return;
    const target = at ?? lastPointer ?? viewCenter();
    let offset = 0;
    for (const file of files) {
      try {
        if (file.type === "image/svg+xml") {
          importSvg(await file.text());
          continue;
        }
        if (!file.type.startsWith("image/")) {
          emitCanvasEvent("error", `${file.name} is not an image.`);
          continue;
        }
        const { src, width, height } = await readImage(file);
        if (disposed) return;
        const fit = Math.min(
          1,
          (canvas.clientWidth * 0.5) / width,
          (canvas.clientHeight * 0.5) / height,
        );
        const size = {
          width: (width * fit) / camera.zoom,
          height: (height * fit) / camera.zoom,
        };
        if (modeRef.current !== "select") setMode("select");
        insert("Add image", [
          {
            id: crypto.randomUUID(),
            type: "image",
            x: target.x - size.width / 2 + offset,
            y: target.y - size.height / 2 + offset,
            ...size,
            src,
          },
        ]);
        offset += 24 / camera.zoom;
      } catch (error) {
        emitCanvasEvent(
          "error",
          error instanceof Error && file.type === "image/svg+xml"
            ? error.message
            : `${file.name} could not be opened.`,
        );
      }
    }
  }

  function handleDragOver(event: DragEvent) {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  }

  function handleDrop(event: DragEvent) {
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;
    event.preventDefault();
    void insertFiles(files, toWorld(event));
  }

  function elementsToExport(selectionOnly: boolean) {
    return selectionOnly && selectedIds.length
      ? selectedInOrder()
      : scene.all();
  }

  /** The AI always gets the default background, whatever people look at. */
  function captureImage(
    selectionOnly = false,
    maxSize = 4096,
    background = DEFAULT_BACKGROUND.color,
  ) {
    const surface = renderer.rasterize(elementsToExport(selectionOnly), {
      background,
      maxSize,
    });
    return new Promise<Blob | null>((resolve) => {
      if (surface) surface.toBlob(resolve, "image/png");
      else resolve(null);
    });
  }

  // --------------------------------------------------
  // Generated content and plots
  // --------------------------------------------------
  function asGroup(elements: CanvasElement[]) {
    if (elements.length < 2) return elements;
    const groupId = crypto.randomUUID();
    return elements.map((element) => ({ ...element, groupId }));
  }

  /**
   * Copies of the elements, where they will be: in the place of others, or
   * else in the middle of the view if it is free.
   */
  function prepareGeneratedElements(
    elements: CanvasElement[],
    { place, resize }: { place?: Bounds | null; resize?: boolean } = {},
  ) {
    let bounds = unionBounds(elements.map(boundsOf));
    if (!bounds || !Object.values(bounds).every(Number.isFinite))
      throw new Error("The generated content has invalid geometry.");
    let copies = withNewIds(elements);
    if (place && resize) {
      const ratio = Math.min(
        (place.maxX - place.minX) / Math.max(1, bounds.maxX - bounds.minX),
        (place.maxY - place.minY) / Math.max(1, bounds.maxY - bounds.minY),
      );
      // Something flat, such as a single line, has no size to go by.
      if (ratio > 0.05 && ratio < 20) {
        const from = bounds;
        const to = {
          ...from,
          maxX: from.minX + (from.maxX - from.minX) * ratio,
          maxY: from.minY + (from.maxY - from.minY) * ratio,
        };
        copies = copies.map((element) => {
          const resized = resizeElement(element, from, to);
          return resized.type !== "text" && resized.strokeWidth
            ? { ...resized, strokeWidth: resized.strokeWidth * ratio }
            : resized;
        });
        bounds = unionBounds(copies.map(boundsOf))!;
      }
    }
    const center = place ? centerOf(place) : viewCenter();
    const halfWidth = (bounds.maxX - bounds.minX) / 2;
    const halfHeight = (bounds.maxY - bounds.minY) / 2;
    const taken =
      !place &&
      scene.query({
        minX: center.x - halfWidth,
        maxX: center.x + halfWidth,
        minY: center.y - halfHeight,
        maxY: center.y + halfHeight,
      }).length > 0;
    // Next to everything there is always room.
    const beside = taken ? scene.contentBounds() : null;
    const dx = beside
      ? beside.maxX + 48 - bounds.minX
      : center.x - (bounds.minX + bounds.maxX) / 2;
    const dy = beside
      ? beside.minY - bounds.minY
      : center.y - (bounds.minY + bounds.maxY) / 2;
    return copies.map((element) => translateElement(element, dx, dy));
  }

  /** Shown only here, and instead of what it is going to replace. */
  function previewGeneratedElements(
    elements: CanvasElement[] | null,
    replaces: readonly string[] = [],
  ) {
    generatedPreview = elements ?? [];
    previewShownAt = performance.now();
    previewReplaces = new Set(elements ? replaces : []);
    const bounds = unionBounds(generatedPreview.map(boundsOf));
    if (bounds) reveal(bounds);
    scheduleRender();
  }

  /** Puts a drawing from the chat on the canvas again. */
  function bringBack(saved: unknown[], replaces: readonly string[]) {
    let elements = withNewIds(saved.filter(isRenderable));
    const bounds = unionBounds(elements.map(boundsOf));
    if (!bounds) return null;
    // Someone may have used the place it had.
    if (!replaces.some((id) => scene.get(id)) && scene.query(bounds).length)
      elements = prepareGeneratedElements(elements);
    if (!insertGeneratedElements(elements, replaces)) return null;
    reveal(unionBounds(elements.map(boundsOf))!);
    return elements.map(({ id }) => id);
  }

  /** Moves the view only when this is not all in sight already. */
  function reveal(bounds: Bounds) {
    const topLeft = camera.worldToScreen(bounds.minX, bounds.minY);
    const bottomRight = camera.worldToScreen(bounds.maxX, bounds.maxY);
    if (
      topLeft.x < inset ||
      topLeft.y < 60 ||
      bottomRight.x > canvas.clientWidth ||
      bottomRight.y > canvas.clientHeight - 60
    )
      zoomToBounds(bounds, camera.zoom);
  }

  /** Moves the view to these elements. False when none of them are left. */
  function showElements(ids: readonly string[]) {
    const bounds = unionBounds(
      ids.flatMap((id) => {
        const element = scene.get(id);
        return element ? [boundsOf(element)] : [];
      }),
    );
    if (!bounds) return false;
    pointedAt = { bounds, at: performance.now() };
    showArea(bounds);
    return true;
  }

  function showArea(bounds: Bounds) {
    zoomToBounds(bounds, Math.min(1.5, Math.max(1, camera.zoom)));
  }

  function insertGeneratedElements(
    elements: CanvasElement[],
    replaces: readonly string[] = [],
  ) {
    // Diagrams come grouped by box, so boxes can be moved one at a time.
    const grouped = elements.some((element) => element.groupId);
    if (
      !insert(
        "Insert generated content",
        grouped ? elements : asGroup(elements),
        { replaces },
      )
    )
      return false;
    generatedPreview = [];
    previewReplaces = new Set();
    if (modeRef.current !== "select") {
      const inserted = selectedIds;
      setMode("select");
      select(inserted);
    }
    return true;
  }

  function plotElement(
    id: string,
    definition: MathDefinition,
    at: Point,
  ): MathElement {
    return {
      ...newStyle("mathematical"),
      id,
      type: "mathematical",
      x: at.x,
      y: at.y,
      definition,
    };
  }

  /** Plots where the preview is, then draws the curve over its dots. */
  function addMathematicalElement(definition: MathDefinition) {
    sampleMath(definition);
    const plot = plotElement(
      crypto.randomUUID(),
      structuredClone(definition),
      mathPreviewAt ?? viewCenter(),
    );
    announceTrace(plot.id);
    if (!insert("Add plot", [plot])) return false;
    mathPreview = mathPreviewAt = null;
    if (modeRef.current !== "select") {
      setMode("select");
      select([plot.id]);
    }
    startTrace(plot.id, settingsRef.current.drawSpeed, true);
    return true;
  }

  function previewMathematicalElement(
    definition: MathDefinition | null,
    time = 0,
  ) {
    if (!definition) {
      mathPreview = mathPreviewAt = null;
      if (gesture?.kind === "place-plot") cancelGesture();
      scheduleRender();
      return;
    }
    sampleMath(definition);
    mathPreviewTime = time;
    const edited = mathPreview?.definition !== definition;
    mathPreviewAt ??= viewCenter();
    mathPreview = plotElement(MATH_PREVIEW_ID, definition, mathPreviewAt);
    // Editing an equation whose preview was left off screen brings it back.
    if (
      edited &&
      !intersects(
        boundsOf(mathPreview),
        camera.viewport(canvas.clientWidth, canvas.clientHeight),
      )
    )
      mathPreviewAt = viewCenter();
    refreshMathPreview();
  }

  /** Rebuilds the dotted preview after its place or the current style changed. */
  function refreshMathPreview() {
    if (!mathPreview || !mathPreviewAt) return;
    mathPreview = {
      ...plotElement(
        MATH_PREVIEW_ID,
        mathPreview.definition as MathDefinition,
        mathPreviewAt,
      ),
      strokeStyle: "dotted",
      opacity: 0.6 * (styleRef.current.opacity ?? 1),
    };
    scheduleRender();
  }

  function changeSelectedMath(
    label: string,
    update: (element: MathElement) => CanvasElement,
  ) {
    return commit(
      label,
      selectedElements()
        .filter(
          (element): element is MathElement => element.type === "mathematical",
        )
        .map((before) => ({ id: before.id, before, after: update(before) })),
    );
  }

  function updateSelectedMath(definition: MathDefinition) {
    sampleMath(definition);
    return changeSelectedMath("Update plot", (element) => ({
      ...element,
      definition: {
        ...structuredClone(definition),
        settings: {
          ...definition.settings,
          // Keeps the size the plot was given on the canvas.
          scale: element.definition.settings.scale ?? definition.settings.scale,
        },
      },
    }));
  }

  // --------------------------------------------------
  // Keyboard
  // --------------------------------------------------
  function refreshModifiers(event: KeyboardEvent) {
    if (!["Shift", "Alt", "Meta", "Control"].includes(event.key)) return;
    modifiers.shift = event.shiftKey;
    modifiers.alt = event.altKey;
    modifiers.command = event.metaKey || event.ctrlKey;
    if (!gesture) hoverTarget(lastPointer);
    if (gesture?.kind === "transform" && gesture.moved && lastPointer)
      updateTransform(gesture, lastPointer);
    scheduleRender();
  }

  function handleKeyDown(event: KeyboardEvent) {
    // A menu or popover that closed on this key has already handled it.
    if (event.defaultPrevented && event.key === "Escape") return;
    if (isTypingTarget(event.target) || isOverlayOpen()) return;
    refreshModifiers(event);
    const key = event.key.toLowerCase();
    const command = event.metaKey || event.ctrlKey;
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (event.code === "Space") {
      event.preventDefault();
      spaceDown = true;
      updateCursor();
      return;
    }
    if (command) {
      if (key === "z")
        run(() => performHistory(event.shiftKey ? "redo" : "undo"));
      else if (key === "y") run(() => performHistory("redo"));
      else if (key === "a") run(() => runCanvasCommand("select-all"));
      else if (key === "d") run(duplicateSelection);
      else if (key === "g") run(() => changeGroup(event.shiftKey));
      else if (event.code === "BracketRight")
        run(() => reorderSelection(event.shiftKey ? "front" : "forward"));
      else if (event.code === "BracketLeft")
        run(() => reorderSelection(event.shiftKey ? "back" : "backward"));
      else if (key === "+" || key === "=") run(() => zoomBy(1.2));
      else if (key === "-") run(() => zoomBy(1 / 1.2));
      else if (key === "0")
        run(() => zoomTo(1, canvas.clientWidth / 2, canvas.clientHeight / 2));
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace")
      run(deleteSelection);
    else if (event.key === "Escape") {
      if (skipTraces()) return;
      if (gesture) cancelGesture();
      else if (selectedIds.length) select([]);
      else setMode("select");
    } else if (event.key === "Enter") {
      const only = selectedElements();
      const text = only[0];
      if (only.length === 1 && text?.type === "text") run(() => editText(text));
    } else if (event.shiftKey && event.code === "Digit1")
      run(() => zoomToFit());
    else if (event.shiftKey && event.code === "Digit2")
      run(() => zoomToFit(true));
    else if (event.key.startsWith("Arrow") && selectedIds.length) {
      // A focused slider uses the arrow keys itself.
      if (event.target instanceof HTMLInputElement) return;
      const step = (event.shiftKey ? 10 : 1) / Math.min(1, camera.zoom);
      const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
      const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
      run(() =>
        commitLive("Nudge", selectedIds, (element) =>
          settleConnector(
            translateElement(element, dx, dy),
            new Set(selectedIds),
            false,
          ),
        ),
      );
    } else if (!event.altKey && !event.shiftKey && !event.repeat) {
      const tool = TOOL_KEYS[key];
      if (tool) run(() => setMode(tool));
    }
  }

  function handleKeyUp(event: KeyboardEvent) {
    refreshModifiers(event);
    if (event.code !== "Space") return;
    spaceDown = false;
    updateCursor();
  }

  function handleWindowBlur() {
    spaceDown = false;
    cancelGesture();
  }

  function flushBeforeLeaving() {
    flushLiveEdit();
    saveView();
  }

  function preventPageZoom(event: WheelEvent) {
    if (event.ctrlKey) event.preventDefault();
  }

  // --------------------------------------------------
  // Start
  // --------------------------------------------------
  const { data } = await axios.get(`${BACKEND_URL}/api/room/${roomId}/canvas`);
  await loadCanvasFont();
  openSaved(data.elements, data.revision);
  restoreView();
  collaboration.attach(options.socket);
  collaboration.joinRoom(roomId, () => revision);

  const listeners = new AbortController();
  const { signal } = listeners;
  const active = { signal, passive: false };
  canvas.addEventListener("pointerdown", handlePointerDown, { signal });
  canvas.addEventListener("pointermove", handlePointerMove, { signal });
  canvas.addEventListener("pointerup", handlePointerUp, { signal });
  canvas.addEventListener("pointercancel", handlePointerCancel, { signal });
  canvas.addEventListener("pointerleave", handlePointerLeave, { signal });
  canvas.addEventListener("dblclick", handleDoubleClick, { signal });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  canvas.addEventListener("wheel", handleWheel, active);
  canvas.addEventListener("gesturestart", handleGestureStart, active);
  canvas.addEventListener("gesturechange", handleGestureChange, active);
  canvas.addEventListener("dragover", handleDragOver, { signal });
  canvas.addEventListener("drop", handleDrop, { signal });
  document.addEventListener("keydown", handleKeyDown, { signal });
  document.addEventListener("keyup", handleKeyUp, { signal });
  document.addEventListener(
    "pointerdown",
    ({ target }) => {
      isReading =
        target instanceof Element && !!target.closest("[data-has-text]");
    },
    { signal, capture: true },
  );
  document.addEventListener("copy", handleCopy, { signal });
  document.addEventListener("cut", handleCopy, { signal });
  document.addEventListener("paste", handlePaste, { signal });
  window.addEventListener("wheel", preventPageZoom, active);
  window.addEventListener("blur", handleWindowBlur, { signal });
  window.addEventListener("pagehide", flushBeforeLeaving, { signal });
  // Letters outside the basic set load when they are first used.
  document.fonts.addEventListener("loadingdone", remeasureText, { signal });
  const resizeObserver = new ResizeObserver(scheduleRender);
  resizeObserver.observe(canvas);
  updateCursor();
  scheduleRender();

  return {
    cleanup() {
      if (disposed) return;
      textEditor.commit();
      flushBeforeLeaving();
      disposed = true;
      listeners.abort();
      resizeObserver.disconnect();
      cancelGesture();
      stopCamera();
      cancelAnimationFrame(renderFrame);
      cancelAnimationFrame(simulationFrame);
      for (const { expires } of remotePreviews.values()) clearTimeout(expires);
      for (const { timer } of expectedTraces.values()) clearTimeout(timer);
      collaboration.dispose();
      renderer.dispose();
    },
    setSocket: (socket: WebSocket | null) => collaboration.attach(socket),
    hasUnsavedChanges: () => !!liveEdit || collaboration.pendingCount > 0,
    setMode,
    refreshSettings: () => {
      updateCursor();
      scheduleRender();
    },
    runCanvasCommand,
    editSelectionStyle,
    clearCanvas,
    zoomBy,
    zoomToFit,
    resetZoom: () => zoomTo(1, canvas.clientWidth / 2, canvas.clientHeight / 2),
    setViewportCenter,
    insertFiles,
    exportSvg: async (selectionOnly: boolean, background: string) =>
      exportSvg(elementsToExport(selectionOnly), {
        background,
        fontFace: await canvasFontFace(),
      }),
    captureImage,
    getSelectedShapesInfo: () =>
      selectedElements().map((shape: Shape) => {
        const { minX, minY, maxX, maxY } = geometryBoundsOf(shape);
        return {
          shape,
          bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
        };
      }),
    prepareGeneratedElements,
    previewGeneratedElements,
    bringBack,
    elementsOf: (ids: readonly string[]) =>
      ids.flatMap((id) => scene.get(id) ?? []),
    /** Selects what is left of these. False when nothing is. */
    selectElements(ids: readonly string[]) {
      const left = ids.filter((id) => scene.get(id));
      if (!left.length) return false;
      setMode("select");
      select(left);
      return true;
    },
    showElements,
    showArea,
    setInset,
    hasElements: (ids: readonly string[]) => ids.some((id) => scene.get(id)),
    /** What a picture of the selection shows, to find problems in it later. */
    pictureContent(): PictureContent | null {
      const parts = selectedInOrder().map((element) => ({
        id: element.id,
        bounds: boundsOf(element),
      }));
      const area = unionBounds(parts.map(({ bounds }) => bounds));
      if (!area) return null;
      const { minX, minY, maxX, maxY } = area;
      const padding = PICTURE_PADDING;
      return {
        parts,
        area: {
          minX: minX - padding,
          minY: minY - padding,
          maxX: maxX + padding,
          maxY: maxY + padding,
        },
      };
    },
    placeAnswers: (answers: Answer[], picture: PictureContent | null) =>
      placeAnswers(answers, picture, scene, viewCenter()),
    /** Writes the working below its answer. Returns the id of the text. */
    addSteps(content: string, answerIds: readonly string[]) {
      const answers = answerIds.flatMap((id) => scene.get(id) ?? []);
      const answer = answers.find((element) => element.type === "text");
      const size = answer?.type === "text" ? fontSizeOf(answer) * 0.6 : 18;
      const text = placeText(
        content,
        Math.min(28, Math.max(14, size)),
        unionBounds(answers.map(boundsOf)),
        scene,
        viewCenter(),
      );
      if (!insertGeneratedElements([text])) return null;
      reveal(boundsOf(text));
      return text.id;
    },
    selectionBounds: () => unionBounds(selectedElements().map(boundsOf)),
    /** Chat, typing and the like. False while offline. */
    sendChat: (message: Record<string, unknown> & { type: string }) =>
      collaboration.sendEphemeral({ ...message, roomId }),
    insertGeneratedElements,
    addMathematicalElement,
    previewMathematicalElement,
    controlSelectedSimulation: (
      action: "play" | "pause" | "restart" | "seek",
      value?: number,
    ) => {
      selectedIds.forEach((id) => plotTraces.delete(id));
      return controlSimulations(selectedIds, action, value);
    },
    /** Draws the selected plots again from scratch, for everyone. */
    replaySelectedPlots() {
      for (const element of selectedElements())
        if (element.type === "mathematical") {
          announceTrace(element.id);
          startTrace(element.id, settingsRef.current.drawSpeed, true);
        }
    },
    updateSelectedMath,
    convertSelectedMath: () =>
      changeSelectedMath("Convert plot", convertMathElement),
  };
}
