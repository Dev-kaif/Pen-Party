import type { CanvasElement } from "./elements.js";
import type { Camera } from "./camera.js";
import type { Scene } from "./scene.js";
import { ImageResources } from "./resources.js";
import { traceFreehand } from "./tools.js";
import { frameBox, frameHandles, selectionFrame } from "./manipulation.js";
import {
  boundsOf,
  centerOf,
  geometryBoundsOf,
  unionBounds,
} from "./geometry.js";
import { fontOf, measureText } from "./text.js";
import { mathematicalSegments, plotFrame } from "./math.js";
import { arrowHead } from "./arrow.js";
import { isLight, onLightBackground } from "./background.js";
import { controlOf } from "./curve.js";
import {
  plotTraceProgress,
  splitPlotTrace,
  type PlotTraceFrame,
} from "./plotTrace.js";
import { simulationPosition, type MathDefinition } from "@repo/math-engine";

export type RenderOptions = {
  /** Elements about to be erased, drawn faded. */
  dimmed?: ReadonlySet<string>;
  /** Hide the resize handles, for example while a drag is in progress. */
  handles?: boolean;
  /** The pattern behind the drawing, for a light or a dark background. */
  grid?: { pattern: "dots" | "grid" | "plain"; light: boolean };
  /** Plots being drawn live. Pass their ids in `hidden` as well. */
  traces?: ReadonlyMap<string, PlotTraceFrame>;
};

/** Selection marks. Dark and yellow together show up on any background. */
const MARK = { dark: "#111111", yellow: "#FFEB3B" };
/** The thin outline around each shape of a larger selection. */
const INK = { light: "#111111", dark: "#f5f5f2" };
const HANDLE_SIZE = 10;

/** Strokes the current path as a selection outline. Expects screen pixels. */
export function strokeSelection(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.strokeStyle = MARK.dark;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = MARK.yellow;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** The space around what a picture shows. */
export const PICTURE_PADDING = 24;

export class CanvasRenderer {
  private sceneCanvas = document.createElement("canvas");
  private overlayCanvas = document.createElement("canvas");
  private sceneDirty = true;
  private liftedKey = "";
  private light = false;
  private resources: ImageResources;
  /** Elements are never changed, only replaced. */
  private paths = new WeakMap<CanvasElement, Path2D>();
  constructor(
    private canvas: HTMLCanvasElement,
    private context: CanvasRenderingContext2D,
    onResourceLoad: () => void = () => {},
  ) {
    this.resources = new ImageResources(128, onResourceLoad);
  }
  invalidateScene() {
    this.sceneDirty = true;
  }
  render(
    scene: Scene,
    camera: Camera,
    selection: ReadonlySet<string>,
    previews: ReadonlyMap<string, CanvasElement>,
    hidden: ReadonlySet<string> = new Set(),
    simulationTimes: ReadonlyMap<string, number> = new Map(),
    options: RenderOptions = {},
  ) {
    const light = options.grid?.light ?? false;
    if (light !== this.light) this.sceneDirty = true;
    this.light = light;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    const visibleElements = scene.query(
      camera.viewport(rect.width, rect.height),
    );
    for (const surface of [this.canvas, this.sceneCanvas, this.overlayCanvas]) {
      if (surface.width !== width || surface.height !== height) {
        surface.width = width;
        surface.height = height;
        this.sceneDirty = true;
      }
    }
    const moving = [...previews.values()].sort((a, b) =>
      scene.compareLayers(a, b),
    );
    const lifted = this.liftedAbove(
      moving,
      visibleElements.filter(
        ({ id }) => !hidden.has(id) && !simulationTimes.has(id),
      ),
      scene,
    );
    const liftedKey = [...lifted].map(({ id }) => id).join();
    if (liftedKey !== this.liftedKey) {
      this.liftedKey = liftedKey;
      this.sceneDirty = true;
    }
    const sceneContext = this.sceneCanvas.getContext("2d")!;
    if (this.sceneDirty) {
      this.resources.begin();
      sceneContext.setTransform(1, 0, 0, 1, 0, 0);
      sceneContext.clearRect(0, 0, width, height);
      sceneContext.setTransform(
        dpr * camera.zoom,
        0,
        0,
        dpr * camera.zoom,
        dpr * camera.x,
        dpr * camera.y,
      );
      for (const element of visibleElements) {
        const dynamicSimulation =
          element.type === "mathematical" &&
          element.definition.animation?.dynamicGeometry &&
          simulationTimes.has(element.id);
        if (
          !hidden.has(element.id) &&
          !dynamicSimulation &&
          !lifted.has(element)
        )
          this.drawElement(
            sceneContext,
            element,
            0,
            options.dimmed?.has(element.id) ? 0.25 : 1,
          );
      }
      this.sceneDirty = false;
    }
    const overlay = this.overlayCanvas.getContext("2d")!;
    overlay.setTransform(1, 0, 0, 1, 0, 0);
    overlay.clearRect(0, 0, width, height);
    overlay.setLineDash([]);
    overlay.setTransform(
      dpr * camera.zoom,
      0,
      0,
      dpr * camera.zoom,
      dpr * camera.x,
      dpr * camera.y,
    );
    for (const element of visibleElements) {
      const time = simulationTimes.get(element.id);
      if (time === undefined || hidden.has(element.id)) continue;
      if (
        element.type === "mathematical" &&
        element.definition.animation?.dynamicGeometry
      )
        this.drawElement(overlay, element, time);
      this.drawSimulationMarker(overlay, element, time, dpr);
    }
    const layers = lifted.size
      ? [...moving, ...lifted].sort((a, b) => scene.compareLayers(a, b))
      : moving;
    for (const element of layers) {
      const time = simulationTimes.get(element.id) ?? 0;
      this.drawElement(
        overlay,
        element,
        time,
        options.dimmed?.has(element.id) ? 0.25 : 1,
      );
      this.drawSimulationMarker(overlay, element, time, dpr);
    }
    for (const [id, frame] of options.traces ?? []) {
      const element = scene.get(id);
      if (element?.type === "mathematical")
        this.drawPlotTrace(overlay, element, frame, dpr);
    }
    const selected = [...selection]
      .map((id) => previews.get(id) ?? scene.get(id))
      .filter((e): e is CanvasElement => !!e);
    this.drawSelection(overlay, selected, camera, dpr, options.handles ?? true);
    const output = this.context;
    output.setTransform(1, 0, 0, 1, 0, 0);
    output.clearRect(0, 0, width, height);
    if (options.grid && options.grid.pattern !== "plain")
      this.drawGrid(output, camera, width, height, dpr, options.grid);
    output.drawImage(this.sceneCanvas, 0, 0);
    output.drawImage(this.overlayCanvas, 0, 0);
  }

  /**
   * Moving elements are drawn over the rest of the scene. Whatever belongs in
   * front of them, and touches them, has to be drawn over them again.
   */
  private liftedAbove(
    moving: readonly CanvasElement[],
    others: readonly CanvasElement[],
    scene: Scene,
  ) {
    const lifted = new Set<CanvasElement>();
    if (!moving.length) return lifted;
    const below = moving.map((element) => ({
      element,
      bounds: boundsOf(element),
    }));
    for (const element of others) {
      // Old eraser strokes only work on the layer they are part of.
      if (element.type === "eraser") continue;
      const bounds = scene.getBounds(element.id) ?? boundsOf(element);
      const covered = below.some(
        (item) =>
          item.bounds.minX <= bounds.maxX &&
          item.bounds.maxX >= bounds.minX &&
          item.bounds.minY <= bounds.maxY &&
          item.bounds.maxY >= bounds.minY &&
          scene.compareLayers(item.element, element) < 0,
      );
      if (!covered) continue;
      lifted.add(element);
      below.push({ element, bounds });
    }
    return lifted;
  }

  /** Draws elements alone, without the grid or selection, for export and AI input. */
  rasterize(
    elements: readonly CanvasElement[],
    {
      padding = PICTURE_PADDING,
      scale = 2,
      background,
      maxSize = 4096,
    }: {
      padding?: number;
      scale?: number;
      background?: string;
      maxSize?: number;
    } = {},
  ): HTMLCanvasElement | null {
    const bounds = unionBounds(elements.map(boundsOf));
    if (!bounds) return null;
    const width = bounds.maxX - bounds.minX + padding * 2;
    const height = bounds.maxY - bounds.minY + padding * 2;
    const ratio = Math.min(scale, maxSize / Math.max(width, height));
    const createSurface = () => {
      const surface = document.createElement("canvas");
      surface.width = Math.max(1, Math.round(width * ratio));
      surface.height = Math.max(1, Math.round(height * ratio));
      return surface;
    };
    // Old eraser strokes punch holes, so the background goes on afterwards.
    const layer = createSurface();
    const context = layer.getContext("2d");
    if (!context) return null;
    context.setTransform(
      ratio,
      0,
      0,
      ratio,
      (padding - bounds.minX) * ratio,
      (padding - bounds.minY) * ratio,
    );
    const { light } = this;
    this.light = !!background && isLight(background);
    for (const element of elements) this.drawElement(context, element);
    this.light = light;
    if (!background) return layer;
    const output = createSurface();
    const outputContext = output.getContext("2d");
    if (!outputContext) return null;
    outputContext.fillStyle = background;
    outputContext.fillRect(0, 0, output.width, output.height);
    outputContext.drawImage(layer, 0, 0);
    return output;
  }

  private drawGrid(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    width: number,
    height: number,
    dpr: number,
    { pattern, light }: NonNullable<RenderOptions["grid"]>,
  ) {
    let step = 24 * camera.zoom;
    while (step < 18) step *= 2;
    while (step > 48) step /= 2;
    step *= dpr;
    const offset = (value: number) => (((value * dpr) % step) + step) % step;
    const ink = light ? "0, 0, 0" : "255, 255, 255";
    if (pattern === "grid") {
      const line = Math.max(1, Math.round(dpr));
      ctx.fillStyle = `rgba(${ink}, 0.07)`;
      for (let x = offset(camera.x); x < width; x += step)
        ctx.fillRect(Math.round(x), 0, line, height);
      for (let y = offset(camera.y); y < height; y += step)
        ctx.fillRect(0, Math.round(y), width, line);
      return;
    }
    const size = Math.max(1, Math.round(1.25 * dpr));
    ctx.fillStyle = `rgba(${ink}, ${light ? 0.2 : 0.11})`;
    for (let x = offset(camera.x); x < width; x += step)
      for (let y = offset(camera.y); y < height; y += step)
        ctx.fillRect(Math.round(x), Math.round(y), size, size);
  }

  private drawSelection(
    ctx: CanvasRenderingContext2D,
    selected: CanvasElement[],
    camera: Camera,
    dpr: number,
    showHandles: boolean,
  ) {
    const frame = selectionFrame(selected);
    if (!frame) return;
    ctx.save();
    // Screen pixels keep the box crisp at every zoom level.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.setLineDash([]);
    /** Traces a box turned around its own center. */
    const trace = (
      { minX, minY, maxX, maxY }: ReturnType<typeof boundsOf>,
      rotation: number,
      gap = 0,
    ) => {
      const center = camera.worldToScreen((minX + maxX) / 2, (minY + maxY) / 2);
      const width = (maxX - minX) * camera.zoom + gap * 2;
      const height = (maxY - minY) * camera.zoom + gap * 2;
      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(rotation);
      ctx.beginPath();
      ctx.rect(-width / 2, -height / 2, width, height);
      ctx.restore();
    };
    if (selected.length > 1 && selected.length <= 200) {
      ctx.strokeStyle = this.light ? INK.light : INK.dark;
      ctx.lineWidth = 1;
      for (const element of selected) {
        trace(boundsOf({ ...element, rotation: 0 }), element.rotation ?? 0, 3);
        ctx.stroke();
      }
    }
    if (!frame.endpoints) {
      trace(frameBox(frame, camera.zoom), frame.rotation);
      strokeSelection(ctx);
    }
    if (showHandles) {
      const handles = frameHandles(frame, camera.zoom).map((item) => ({
        handle: item.handle,
        ...camera.worldToScreen(item.x, item.y),
      }));
      const rotate = handles.find(({ handle }) => handle === "rotate");
      if (rotate) {
        const nw = handles[0]!;
        const ne = handles[1]!;
        ctx.beginPath();
        ctx.moveTo((nw.x + ne.x) / 2, (nw.y + ne.y) / 2);
        ctx.lineTo(rotate.x, rotate.y);
        strokeSelection(ctx);
      }
      ctx.fillStyle = MARK.yellow;
      ctx.strokeStyle = MARK.dark;
      ctx.lineWidth = 2;
      // The border lies inside the size.
      const half = HANDLE_SIZE / 2 - 1;
      for (const { handle, x, y } of handles) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(frame.rotation);
        ctx.beginPath();
        // Round handles turn or bend, square ones change the size.
        if (handle === "rotate" || handle === "middle")
          ctx.arc(0, 0, half, 0, Math.PI * 2);
        else ctx.rect(-half, -half, half * 2, half * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawElement(
    ctx: CanvasRenderingContext2D,
    e: CanvasElement,
    time = 0,
    fade = 1,
  ) {
    ctx.save();
    try {
      this.paintElement(ctx, e, time, fade);
    } catch {
      // One element that makes no sense must not take the others with it.
    }
    ctx.restore();
  }

  private paintElement(
    ctx: CanvasRenderingContext2D,
    e: CanvasElement,
    time: number,
    fade: number,
  ) {
    if (this.light) e = onLightBackground(e);
    if (e.rotation) {
      const { x, y } = centerOf(geometryBoundsOf(e));
      ctx.translate(x, y);
      ctx.rotate(e.rotation);
      ctx.translate(-x, -y);
    }
    const opacity = (e.opacity ?? 1) * fade;
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = e.strokeColor ?? "#fff";
    ctx.fillStyle = e.fillColor ?? "transparent";
    ctx.lineWidth = e.strokeWidth ?? 1;
    ctx.lineJoin = e.lineJoin ?? "round";
    ctx.lineCap = e.lineCap ?? "round";
    if (e.strokeStyle === "dashed")
      ctx.setLineDash([ctx.lineWidth * 3 + 4, ctx.lineWidth * 2 + 4]);
    else if (e.strokeStyle === "dotted")
      ctx.setLineDash([0.01, ctx.lineWidth * 2 + 2]);
    if (e.type === "eraser") ctx.globalCompositeOperation = "destination-out";
    switch (e.type) {
      case "rectangle": {
        const path = this.pathFor(e);
        ctx.fill(path);
        ctx.stroke(path);
        break;
      }
      case "circle": {
        const path = this.pathFor(e);
        ctx.fill(path);
        ctx.stroke(path);
        break;
      }
      case "vectorPath": {
        const path = this.pathFor(e);
        if (e.fillColor) {
          ctx.globalAlpha = opacity * (e.fillOpacity ?? 1);
          ctx.fill(path, e.fillRule ?? "nonzero");
        }
        if (e.strokeColor) {
          ctx.globalAlpha = opacity * (e.strokeOpacity ?? 1);
          ctx.stroke(path);
        }
        break;
      }
      case "mathematical": {
        this.drawPlotFrame(ctx, e);
        if (e.definition.animation?.dynamicGeometry) {
          const path = new Path2D();
          for (const segment of mathematicalSegments(e, time)) {
            if (!segment.length) continue;
            path.moveTo(segment[0]!.x, segment[0]!.y);
            for (const point of segment.slice(1)) path.lineTo(point.x, point.y);
          }
          if (e.strokeColor) ctx.stroke(path);
        } else if (e.strokeColor) ctx.stroke(this.pathFor(e));
        break;
      }
      case "polygon":
      case "polyline": {
        const path = this.pathFor(e);
        if (e.type === "polygon" && e.fillColor)
          ctx.fill(path, e.fillRule ?? "nonzero");
        if (e.strokeColor) ctx.stroke(path);
        break;
      }
      case "line":
      case "arrow":
        this.drawLine(ctx, e);
        break;
      case "triangle":
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2, e.y2);
        ctx.lineTo(e.x3, e.y3);
        ctx.closePath();
        this.paint(ctx, e);
        break;
      case "freehand":
        traceFreehand(ctx, e.points, e.strokeWidth ?? 1);
        break;
      case "eraser":
        if (e.points.length) {
          ctx.beginPath();
          ctx.moveTo(e.points[0]!.x, e.points[0]!.y);
          for (const p of e.points.slice(1)) ctx.lineTo(p.x, p.y);
          ctx.lineWidth =
            e.type === "eraser"
              ? (e.size ?? e.strokeWidth ?? 10)
              : ctx.lineWidth;
          ctx.stroke();
        }
        break;
      case "text": {
        const { lines, lineHeight } = measureText(e);
        ctx.font = fontOf(e);
        ctx.textAlign = e.textAlign ?? "start";
        ctx.setLineDash([]);
        // Text drawn here only has a stroke color, and that is its ink color.
        // An outline is drawn only when imported text sets both.
        const outlined = !!e.fillColor && !!e.strokeColor;
        ctx.fillStyle = e.fillColor ?? e.strokeColor ?? "#fff";
        lines.forEach((line, index) => {
          const y = e.y + index * lineHeight;
          ctx.globalAlpha = opacity * (e.fillOpacity ?? 1);
          ctx.fillText(line, e.x, y);
          if (!outlined) return;
          ctx.globalAlpha = opacity * (e.strokeOpacity ?? 1);
          ctx.strokeText(line, e.x, y);
        });
        break;
      }
      case "image": {
        const src = e.src;
        if (src) {
          const image = this.resources.get(src);
          if (image.complete && image.naturalWidth)
            ctx.drawImage(image, e.x, e.y, e.width, e.height);
          else {
            ctx.fillStyle = "rgba(128, 128, 128, 0.12)";
            ctx.fillRect(e.x, e.y, e.width, e.height);
          }
        }
        break;
      }
      default:
        // Of a kind that is not known here. It stays in the scene, unseen.
        break;
    }
  }
  /** The axes and grid of a plot, growing out from the origin. */
  private drawPlotFrame(
    ctx: CanvasRenderingContext2D,
    e: Extract<CanvasElement, { type: "mathematical" }>,
    progress = 1,
  ) {
    const { grid, axes, scale: unit = 30 } = e.definition.settings;
    if ((!grid && !axes) || progress <= 0) return;
    const frame = plotFrame(e);
    const step = frame.step * unit * progress;
    const width = frame.halfWidth * unit * progress;
    const height = frame.halfHeight * unit * progress;
    ctx.save();
    ctx.setLineDash([]);
    // Thin dark lines on white look fainter than light ones on black.
    ctx.lineWidth =
      (this.light ? 1 : 0.5) / Math.max(0.01, ctx.getTransform().a);
    if (grid) {
      ctx.strokeStyle = this.light
        ? "rgba(71, 85, 105, 0.24)"
        : "rgba(180, 190, 210, 0.18)";
      ctx.beginPath();
      const columns = frame.halfWidth / frame.step;
      for (let i = -columns; i <= columns; i++) {
        ctx.moveTo(e.x + i * step, e.y - height);
        ctx.lineTo(e.x + i * step, e.y + height);
      }
      const rows = frame.halfHeight / frame.step;
      for (let i = -rows; i <= rows; i++) {
        ctx.moveTo(e.x - width, e.y + i * step);
        ctx.lineTo(e.x + width, e.y + i * step);
      }
      ctx.stroke();
    }
    if (axes) {
      ctx.strokeStyle = this.light
        ? "rgba(51, 65, 85, 0.75)"
        : "rgba(210, 220, 240, 0.55)";
      ctx.beginPath();
      ctx.moveTo(e.x - width, e.y);
      ctx.lineTo(e.x + width, e.y);
      ctx.moveTo(e.x, e.y - height);
      ctx.lineTo(e.x, e.y + height);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** A plot part-way through being drawn, with the pen and what is to come. */
  private drawPlotTrace(
    ctx: CanvasRenderingContext2D,
    e: Extract<CanvasElement, { type: "mathematical" }>,
    traceFrame: PlotTraceFrame,
    dpr: number,
  ) {
    if (this.light) e = onLightBackground(e);
    const progress = plotTraceProgress(traceFrame);
    const { drawn, ahead, tip } = splitPlotTrace(
      traceFrame.trace,
      progress.curve,
    );
    const opacity = e.opacity ?? 1;
    const color = e.strokeColor ?? "#fff";
    const width = e.strokeWidth ?? 1;
    const stroke = (segments: typeof drawn) => {
      ctx.beginPath();
      for (const segment of segments)
        segment.forEach(({ x, y }, index) =>
          index ? ctx.lineTo(x, y) : ctx.moveTo(x, y),
        );
      ctx.stroke();
    };
    ctx.save();
    if (e.rotation) {
      const { x, y } = centerOf(geometryBoundsOf(e));
      ctx.translate(x, y);
      ctx.rotate(e.rotation);
      ctx.translate(-x, -y);
    }
    ctx.globalAlpha = opacity;
    this.drawPlotFrame(ctx, e, progress.frame);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.setLineDash([0.01, width * 2 + 2]);
    ctx.globalAlpha = opacity * 0.4;
    stroke(ahead);
    if (e.strokeStyle === "dashed")
      ctx.setLineDash([width * 3 + 4, width * 2 + 4]);
    else if (e.strokeStyle !== "dotted") ctx.setLineDash([]);
    ctx.globalAlpha = opacity;
    stroke(drawn);
    if (tip && progress.curve < 1) {
      const pen = ctx.getTransform().transformPoint(tip);
      const scale = e.definition.settings.scale ?? 30;
      // Screen pixels, so the pen and its label read the same at every zoom.
      ctx.setTransform(dpr, 0, 0, dpr, pen.x, pen.y);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 18);
      glow.addColorStop(0, "rgba(165, 180, 252, 0.85)");
      glow.addColorStop(1, "rgba(129, 140, 248, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = this.light ? "#4f46e5" : "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      const label = `${((tip.x - e.x) / scale).toFixed(1)}, ${((e.y - tip.y) / scale).toFixed(1)}`;
      ctx.font = "500 11px ui-sans-serif, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(23, 23, 31, 0.9)";
      ctx.beginPath();
      ctx.roundRect(14, -28, ctx.measureText(label).width + 12, 20, 6);
      ctx.fill();
      ctx.fillStyle = "#e4e4e7";
      ctx.fillText(label, 20, -17.5);
    }
    ctx.restore();
  }

  private drawSimulationMarker(
    ctx: CanvasRenderingContext2D,
    element: CanvasElement,
    time: number,
    dpr: number,
  ) {
    if (this.light) element = onLightBackground(element);
    if (
      element.type !== "mathematical" ||
      !element.definition.animation?.positionExpressions
    )
      return;
    try {
      const definition = element.definition as MathDefinition;
      const point = simulationPosition(definition, time);
      if (!point) return;
      const scale = definition.settings.scale ?? 30;
      const transformScale = Math.max(0.01, Math.abs(ctx.getTransform().a));
      ctx.save();
      const epicycles = definition.animation?.epicycles;
      if (epicycles?.length) {
        let centerX = element.x;
        let centerY = element.y;
        ctx.strokeStyle = element.strokeColor ?? "#fff";
        ctx.globalAlpha = Math.min(0.65, element.opacity ?? 1);
        ctx.lineWidth = (1.25 * dpr) / transformScale;
        for (const term of epicycles) {
          const radius = Math.abs(term.radius * scale);
          const angle = term.frequency * time;
          ctx.beginPath();
          ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
          ctx.stroke();
          const nextX = centerX + term.radius * scale * Math.cos(angle);
          const nextY = centerY - term.radius * scale * Math.sin(angle);
          ctx.beginPath();
          ctx.moveTo(centerX, centerY);
          ctx.lineTo(nextX, nextY);
          ctx.stroke();
          centerX = nextX;
          centerY = nextY;
        }
      }
      ctx.fillStyle = element.strokeColor ?? "#fff";
      ctx.beginPath();
      ctx.arc(
        element.x + point.x * scale,
        element.y - point.y * scale,
        (5 * dpr) / transformScale,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    } catch {
      // Invalid imported simulation formulas render their static path only.
    }
  }
  private drawLine(
    ctx: CanvasRenderingContext2D,
    e: Extract<CanvasElement, { type: "line" | "arrow" }>,
  ) {
    const head = e.type === "arrow" ? arrowHead(e) : null;
    ctx.beginPath();
    ctx.moveTo(e.x1, e.y1);
    // The shaft stops inside the head so its round cap never pokes past the tip.
    const end = head?.base ?? { x: e.x2, y: e.y2 };
    const control = controlOf(e);
    if (control) ctx.quadraticCurveTo(control.x, control.y, end.x, end.y);
    else ctx.lineTo(end.x, end.y);
    ctx.stroke();
    if (!head) return;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(e.x2, e.y2);
    ctx.lineTo(head.left.x, head.left.y);
    ctx.lineTo(head.right.x, head.right.y);
    ctx.closePath();
    ctx.fillStyle = e.strokeColor ?? "#fff";
    ctx.fill();
  }
  private paint(ctx: CanvasRenderingContext2D, e: CanvasElement) {
    if (e.fillColor) ctx.fill();
    if (e.strokeColor) ctx.stroke();
  }
  private pathFor(e: CanvasElement) {
    const cached = this.paths.get(e);
    if (cached) return cached;
    const path = new Path2D();
    if (e.type === "rectangle") path.rect(e.x, e.y, e.width, e.height);
    else if (e.type === "circle")
      path.ellipse(e.x, e.y, e.radiusX, e.radiusY, 0, 0, Math.PI * 2);
    else if (e.type === "vectorPath") {
      for (const item of e.commands) {
        if (item.command === "M") path.moveTo(e.x + item.x, e.y + item.y);
        else if (item.command === "L") path.lineTo(e.x + item.x, e.y + item.y);
        else if (item.command === "Q")
          path.quadraticCurveTo(
            e.x + item.x1,
            e.y + item.y1,
            e.x + item.x,
            e.y + item.y,
          );
        else if (item.command === "C")
          path.bezierCurveTo(
            e.x + item.x1,
            e.y + item.y1,
            e.x + item.x2,
            e.y + item.y2,
            e.x + item.x,
            e.y + item.y,
          );
        else path.closePath();
      }
    } else if (e.type === "mathematical") {
      for (const segment of mathematicalSegments(e)) {
        if (!segment.length) continue;
        path.moveTo(segment[0]!.x, segment[0]!.y);
        for (const point of segment.slice(1)) path.lineTo(point.x, point.y);
      }
    } else if (e.type === "polygon" || e.type === "polyline") {
      e.points.forEach((point, index) => {
        if (index === 0) path.moveTo(e.x + point.x, e.y + point.y);
        else path.lineTo(e.x + point.x, e.y + point.y);
      });
      if (e.type === "polygon") path.closePath();
    }
    this.paths.set(e, path);
    return path;
  }
  dispose() {
    this.resources.dispose();
    this.sceneCanvas.width = 0;
    this.sceneCanvas.height = 0;
    this.overlayCanvas.width = 0;
    this.overlayCanvas.height = 0;
  }
}
