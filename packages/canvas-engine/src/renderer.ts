import type { CanvasElement } from "./elements.js";
import { Camera } from "./camera.js";
import { Scene } from "./scene.js";
import { ImageResources } from "./resources.js";
import { traceFreehand } from "./tools.js";
import { selectionBounds, selectionHandles } from "./manipulation.js";
import { boundsOf } from "./geometry.js";
import { mathematicalSegments } from "./math.js";
import { simulationPosition, type MathDefinition } from "@repo/math-engine";

export class CanvasRenderer {
  private sceneCanvas = document.createElement("canvas");
  private overlayCanvas = document.createElement("canvas");
  private sceneDirty = true;
  private resources: ImageResources;
  private paths = new Map<string, { element: CanvasElement; path: Path2D }>();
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
  invalidateOverlay() {}
  render(
    scene: Scene,
    camera: Camera,
    selection: ReadonlySet<string>,
    previews: ReadonlyMap<string, CanvasElement>,
    hidden: ReadonlySet<string> = new Set(),
    simulationTimes: ReadonlyMap<string, number> = new Map(),
  ) {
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
    const sceneContext = this.sceneCanvas.getContext("2d")!;
    if (this.sceneDirty) {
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
        if (!hidden.has(element.id) && !dynamicSimulation)
          this.drawElement(sceneContext, element);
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
      if (time === undefined) continue;
      if (
        element.type === "mathematical" &&
        element.definition.animation?.dynamicGeometry
      )
        this.drawElement(overlay, element, time);
      this.drawSimulationMarker(overlay, element, time, dpr);
    }
    for (const element of previews.values()) {
      const time = simulationTimes.get(element.id) ?? 0;
      this.drawElement(overlay, element, time);
      this.drawSimulationMarker(overlay, element, time, dpr);
    }
    overlay.setLineDash([5, 4]);
    overlay.lineWidth = 1 / camera.zoom;
    overlay.strokeStyle = "#00aaff";
    const selected = [...selection]
      .map((id) => previews.get(id) ?? scene.get(id))
      .filter((e): e is CanvasElement => !!e);
    const bounds = selectionBounds(selected);
    if (bounds) {
      overlay.strokeRect(
        bounds.minX,
        bounds.minY,
        bounds.maxX - bounds.minX,
        bounds.maxY - bounds.minY,
      );
      const handles = selectionHandles(bounds, camera.zoom);
      overlay.beginPath();
      overlay.moveTo(handles[1].x, handles[1].y);
      overlay.lineTo(handles[8].x, handles[8].y);
      overlay.strokeStyle = "#00aaff";
      overlay.lineWidth = 1 / camera.zoom;
      overlay.stroke();
      for (const { x, y } of handles) {
        const size = 8 / camera.zoom;
        overlay.fillStyle = "#ffffff";
        overlay.strokeStyle = "#0088dd";
        overlay.lineWidth = 1 / camera.zoom;
        overlay.fillRect(x - size / 2, y - size / 2, size, size);
        overlay.strokeRect(x - size / 2, y - size / 2, size, size);
      }
    }
    const output = this.context;
    output.setTransform(1, 0, 0, 1, 0, 0);
    output.clearRect(0, 0, width, height);
    output.drawImage(this.sceneCanvas, 0, 0);
    output.drawImage(this.overlayCanvas, 0, 0);
  }
  private drawElement(
    ctx: CanvasRenderingContext2D,
    e: CanvasElement,
    time = 0,
  ) {
    ctx.save();
    if (e.rotation) {
      const b = boundsOf(e),
        cx = (b.minX + b.maxX) / 2,
        cy = (b.minY + b.maxY) / 2;
      ctx.translate(cx, cy);
      ctx.rotate(e.rotation);
      ctx.translate(-cx, -cy);
    }
    ctx.globalAlpha = e.opacity ?? 1;
    ctx.strokeStyle = e.strokeColor ?? "#fff";
    ctx.fillStyle = e.fillColor ?? "transparent";
    ctx.lineWidth = e.strokeWidth ?? 1;
    ctx.lineJoin = e.lineJoin ?? "round";
    ctx.lineCap = e.lineCap ?? "round";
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
          ctx.globalAlpha = (e.opacity ?? 1) * (e.fillOpacity ?? 1);
          ctx.fill(path, e.fillRule ?? "nonzero");
        }
        if (e.strokeColor) {
          ctx.globalAlpha = (e.opacity ?? 1) * (e.strokeOpacity ?? 1);
          ctx.stroke(path);
        }
        break;
      }
      case "mathematical": {
        const unit = e.definition.settings.scale ?? 30;
        const extent =
          Math.min(
            100,
            Math.max(5, (e.definition.domain[1] - e.definition.domain[0]) / 2),
          ) * unit;
        if (e.definition.settings.grid || e.definition.settings.axes) {
          ctx.save();
          ctx.lineWidth = 0.5 / Math.max(0.01, ctx.getTransform().a);
          ctx.strokeStyle = "rgba(180, 190, 210, 0.18)";
          if (e.definition.settings.grid) {
            ctx.beginPath();
            for (let i = -10; i <= 10; i++) {
              const p = i * unit;
              ctx.moveTo(e.x + p, e.y - extent);
              ctx.lineTo(e.x + p, e.y + extent);
              ctx.moveTo(e.x - extent, e.y + p);
              ctx.lineTo(e.x + extent, e.y + p);
            }
            ctx.stroke();
          }
          if (e.definition.settings.axes) {
            ctx.strokeStyle = "rgba(210, 220, 240, 0.55)";
            ctx.beginPath();
            ctx.moveTo(e.x - extent, e.y);
            ctx.lineTo(e.x + extent, e.y);
            ctx.moveTo(e.x, e.y - extent);
            ctx.lineTo(e.x, e.y + extent);
            ctx.stroke();
          }
          ctx.restore();
        }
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
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2, e.y2);
        ctx.stroke();
        if (e.type === "arrow") {
          const a = Math.atan2(e.y2 - e.y1, e.x2 - e.x1),
            l = Math.max(10, ctx.lineWidth * 5);
          ctx.beginPath();
          ctx.moveTo(e.x2, e.y2);
          ctx.lineTo(
            e.x2 - l * Math.cos(a - Math.PI / 7),
            e.y2 - l * Math.sin(a - Math.PI / 7),
          );
          ctx.lineTo(
            e.x2 - l * Math.cos(a + Math.PI / 7),
            e.y2 - l * Math.sin(a + Math.PI / 7),
          );
          ctx.closePath();
          ctx.fillStyle = e.strokeColor ?? "#fff";
          ctx.fill();
        }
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
      case "text":
        ctx.font = `${e.fontWeight ?? "normal"} ${e.fontSize ?? (e.strokeWidth ?? 3) * 10}px ${e.fontFamily ?? "sans-serif"}`;
        ctx.textAlign = e.textAlign ?? "start";
        if (e.fillColor ?? e.strokeColor) {
          ctx.globalAlpha = (e.opacity ?? 1) * (e.fillOpacity ?? 1);
          ctx.fillStyle = e.fillColor ?? e.strokeColor ?? "#fff";
          ctx.fillText(e.content, e.x, e.y);
        }
        if (e.strokeColor) {
          ctx.globalAlpha = (e.opacity ?? 1) * (e.strokeOpacity ?? 1);
          ctx.strokeStyle = e.strokeColor;
          ctx.strokeText(e.content, e.x, e.y);
        }
        break;
      case "image": {
        const src = e.src;
        if (src) {
          const image = this.resources.get(src);
          if (image.complete && image.naturalWidth)
            ctx.drawImage(image, e.x, e.y, e.width, e.height);
        }
        break;
      }
      default:
        // Opaque legacy elements stay in the scene until a renderer is available.
        break;
    }
    ctx.restore();
  }
  private drawSimulationMarker(
    ctx: CanvasRenderingContext2D,
    element: CanvasElement,
    time: number,
    dpr: number,
  ) {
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
  private paint(ctx: CanvasRenderingContext2D, e: CanvasElement) {
    if (e.fillColor) ctx.fill();
    if (e.strokeColor) ctx.stroke();
  }
  private pathFor(e: CanvasElement) {
    const cached = this.paths.get(e.id);
    if (cached?.element === e) return cached.path;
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
    this.paths.delete(e.id);
    this.paths.set(e.id, { element: e, path });
    if (this.paths.size > 2048)
      this.paths.delete(this.paths.keys().next().value!);
    return path;
  }
  dispose() {
    this.resources.dispose();
    this.paths.clear();
    this.sceneCanvas.width = 0;
    this.sceneCanvas.height = 0;
    this.overlayCanvas.width = 0;
    this.overlayCanvas.height = 0;
  }
}
