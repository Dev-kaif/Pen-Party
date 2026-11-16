"use client";

import { useEffect, useRef, useState } from "react";
import initDraw from "../../../Component/canvas Logic";
import { Shape } from "../../../Component/canvas Logic";
import type { CanvasElement } from "@repo/canvas-engine";
import {
  Circle,
  Eraser,
  Minus,
  MoveRight,
  Pencil,
  RectangleHorizontal,
  Triangle,
  TypeOutline,
  Settings as SettingsIcon,
  Trash,
  LogOut,
  X,
  Play,
  TextCursor,
  Scissors,
  ZoomIn,
  ZoomOut,
  Undo2,
  Redo2,
  Sigma,
} from "lucide-react";
import useSocket from "../../../Component/socket/useSocket";
import axios from "axios";
import { BACKEND_URL } from "../../../Component/Config";
import { useNotification } from "../../../Component/notification/notification";
import { useRouter } from "next/navigation";
import { compileSvg } from "@repo/canvas-engine";
import {
  MATH_PRESETS,
  SIMULATION_ASSUMPTIONS,
  SIMULATION_PRESETS,
  type MathDefinition,
} from "@repo/math-engine";

// Define available drawing modes
type DrawingMode =
  | "rect"
  | "circle"
  | "line"
  | "triangle"
  | "freehand"
  | "text"
  | "eraser"
  | "precision-eraser"
  | "arrow"
  | "select"
  | null;

interface Param {
  params: Promise<{ slug: string }>;
}

type CanvasViewport = {
  zoom: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  content: { minX: number; minY: number; maxX: number; maxY: number } | null;
  items: Array<{ minX: number; minY: number; maxX: number; maxY: number }>;
};

const Page = ({ params }: Param) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const eraserCursorRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<DrawingMode>(null);
  const [mode, setMode] = useState<DrawingMode>(null);
  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [viewport, setViewport] = useState<CanvasViewport | null>(null);

  const { addNotification } = useNotification();
  // Stroke settings (default: white & 3)
  const [strokeColor, setStrokeColor] = useState("#ffffff");
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [fillColor, setFillColor] = useState("#ffffff");
  const [elementOpacity, setElementOpacity] = useState(1);
  const [mathOpen, setMathOpen] = useState(false);
  const [mathPreviewEnabled, setMathPreviewEnabled] = useState(false);
  const [mathDefinition, setMathDefinition] = useState<MathDefinition>({
    ...MATH_PRESETS.Sine!,
    variables: { a: 1 },
    settings: { ...MATH_PRESETS.Sine!.settings },
  });
  const [mathError, setMathError] = useState("");
  const [simulationTime, setSimulationTime] = useState(0);
  const [simulationPlaying, setSimulationPlaying] = useState(false);
  const simulationTimeRef = useRef(0);
  const updateSimulationTime = (time: number) => {
    simulationTimeRef.current = time;
    setSimulationTime(time);
  };

  const updateMathDefinition = (
    update: (current: MathDefinition) => MathDefinition,
  ) => {
    setMathPreviewEnabled(true);
    setMathDefinition(update);
  };

  const setMathMode = (mode: MathDefinition["mode"]) => {
    updateMathDefinition((current) => ({
      ...current,
      mode,
      expressions:
        mode === "parametric"
          ? [current.expressions[0] ?? "", current.expressions[1] ?? ""]
          : [current.expressions[0] ?? ""],
    }));
  };

  const setMathExpression = (index: number, value: string) => {
    updateMathDefinition((current) => {
      const expressions = [...current.expressions];
      expressions[index] = value;
      return {
        ...current,
        expressions:
          current.mode === "parametric"
            ? [expressions[0] ?? "", expressions[1] ?? ""]
            : [value],
      };
    });
  };

  // New state for storing the AI response
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [runningAi, setRunningAi] = useState(false);
  const [vectorDialogMode, setVectorDialogMode] = useState<
    "generate" | "improve" | null
  >(null);
  const [vectorPrompt, setVectorPrompt] = useState("");
  const [includeSelectionScreenshot, setIncludeSelectionScreenshot] =
    useState(false);
  const [vectorAiBusy, setVectorAiBusy] = useState(false);
  const [vectorPreview, setVectorPreview] = useState<CanvasElement[]>([]);
  const vectorRequestRef = useRef(0);

  // Refs to hold dynamic stroke settings so they’re used in drawing operations.
  const strokeColorRef = useRef(strokeColor);
  const strokeWidthRef = useRef(strokeWidth);
  const router = useRouter();
  const socket = useSocket();
  const latestSocketRef = useRef<WebSocket | null>(socket);
  latestSocketRef.current = socket;
  const currentUserIdRef = useRef<number | null>(null);
  const canvasInitStartedRef = useRef(false);
  const canvasAliveRef = useRef(true);
  const [connectionStatus, setConnectionStatus] = useState("connecting");
  const [pendingSaves, setPendingSaves] = useState(0);
  const [canvasInitRetry, setCanvasInitRetry] = useState(0);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [collaborators, setCollaborators] = useState<
    Array<{
      userId: number;
      name: string;
      color: string;
      x?: number;
      y?: number;
    }>
  >([]);
  const [roomId, setRoomId] = useState();
  const [roomRole, setRoomRole] = useState<string | null>(null);
  const [roomOwnerId, setRoomOwnerId] = useState<number | null>(null);

  useEffect(() => {
    let lastUpdate = 0;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let latest: CanvasViewport | undefined;
    const onViewport = (event: Event) => {
      latest = (event as CustomEvent<CanvasViewport>).detail;
      const elapsed = performance.now() - lastUpdate;
      if (elapsed >= 80) {
        lastUpdate = performance.now();
        setViewport(latest);
      } else if (!timeout) {
        timeout = setTimeout(() => {
          if (latest) setViewport(latest);
          lastUpdate = performance.now();
          timeout = undefined;
        }, 80 - elapsed);
      }
    };
    window.addEventListener("canvas:viewport", onViewport);
    return () => {
      window.removeEventListener("canvas:viewport", onViewport);
      if (timeout) clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    const onToolChange = (event: Event) => {
      const nextMode = (event as CustomEvent<DrawingMode>).detail;
      modeRef.current = nextMode;
      setMode(nextMode);
    };
    window.addEventListener("canvas:tool-change", onToolChange);
    return () => window.removeEventListener("canvas:tool-change", onToolChange);
  }, []);

  useEffect(() => {
    async function getRoomId() {
      const slug = (await params).slug;
      const roomIdRes = await axios.get(`${BACKEND_URL}/api/room/slug/${slug}`);
      const room = roomIdRes.data.room.id;
      setRoomId(room);
      setRoomRole(roomIdRes.data.role ?? null);
      setRoomOwnerId(roomIdRes.data.room.adminId ?? null);
    }
    getRoomId();
  }, [params]);

  // Helper function that formats the AI response by removing curly braces and quotes.
  const formatAIResponse = (response: string) => {
    try {
      const parsed = JSON.parse(response);
      return Object.entries(parsed)
        .map(([key, value]) => {
          // If the value is an object, stringify it with indentation.
          const formattedValue =
            typeof value === "object" && value !== null
              ? JSON.stringify(value, null, 2)
              : value;
          return `${key}: ${formattedValue}`;
        })
        .join("\n");
    } catch (error: any) {
      return response;
    }
  };

  // AI send handler
  const handleSend = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRunningAi(true);
    // Convert the canvas content to a Blob.
    canvas.toBlob(async (blob) => {
      if (!blob || !socket) {
        return;
      }

      // Prepare FormData and append the blob.
      const formData = new FormData();
      formData.append("image", blob, "canvas.png");

      try {
        // Send a POST request to the /analyze endpoint using Axios.
        const response = await axios.post(
          `${BACKEND_URL}/api/analyze/ai`,
          formData,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
          },
        );

        // Store the first analysis result as a string in state.
        setAiResponse(JSON.stringify(response.data.analysisResult[0]));
        const message = {
          type: "ai",
          roomId,
          message: JSON.stringify(response.data.analysisResult[0]),
        };
        socket.send(JSON.stringify(message));
      } catch (error: any) {
        setAiResponse(JSON.stringify(error.rawData[0]));
      } finally {
        setRunningAi(false);
      }
    }, "image/png");
  };

  const cleanupRef = useRef<
    | {
        cleanup: () => void;
        setSocket: (socket: WebSocket | null) => void;
        addShapeLocally: (shape: Shape) => void;
        isCanvasEmpty: () => boolean;
        getSelectedShapesInfo: () => Array<{
          shape: Shape;
          index: number;
          bounds: { x: number; y: number; width: number; height: number };
        }>;
        deleteShapeById: (id: string) => void;
        editSelectionStyle: (style: {
          strokeColor?: string;
          strokeWidth?: number;
          fillColor?: string;
          opacity?: number;
        }) => void;
        runCanvasCommand: (
          command:
            | "undo"
            | "redo"
            | "group"
            | "ungroup"
            | "front"
            | "back"
            | "forward"
            | "backward"
            | "delete",
        ) => void;
        setZoom: (zoom: number) => void;
        zoomBy: (factor: number) => void;
        setViewportCenter: (x: number, y: number) => void;
        clearCanvas: () => boolean;
        resetView: (fallback?: { x: number; y: number }) => void;
        captureSelectedAreaBlob: () => Promise<Blob | null>;
        prepareGeneratedElements: (
          elements: CanvasElement[],
        ) => CanvasElement[];
        previewGeneratedElements: (elements: CanvasElement[] | null) => void;
        insertGeneratedElements: (elements: CanvasElement[]) => boolean;
        importSvgElements: (
          elements: import("@repo/canvas-engine").CanvasElement[],
        ) => boolean;
        exportSvgSelection: () => string;
        addMathematicalElement: (definition: MathDefinition) => boolean;
        previewMathematicalElement: (
          definition: MathDefinition | null,
          time?: number,
        ) => void;
        controlSelectedSimulation: (
          action: "play" | "pause" | "restart" | "seek",
          value?: number,
        ) => boolean;
        updateSelectedSimulation: (definition: MathDefinition) => boolean;
        convertSelectedMath: () => boolean;
      }
    | undefined
  >(undefined);
  const svgFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!mathOpen || !mathPreviewEnabled) {
      cleanupRef.current?.previewMathematicalElement(null);
      return;
    }
    try {
      cleanupRef.current?.previewMathematicalElement(
        mathDefinition,
        simulationTime,
      );
      setMathError("");
    } catch (error) {
      cleanupRef.current?.previewMathematicalElement(null);
      setMathError(
        error instanceof Error ? error.message : "Invalid expression",
      );
    }
    return () => cleanupRef.current?.previewMathematicalElement(null);
  }, [mathOpen, mathPreviewEnabled, mathDefinition, simulationTime]);

  useEffect(() => {
    const onSimulationTime = (event: Event) => {
      const detail = (event as CustomEvent<{ time: number; playing: boolean }>)
        .detail;
      updateSimulationTime(detail.time);
      setSimulationPlaying(detail.playing);
    };
    window.addEventListener("canvas:simulation-time", onSimulationTime);
    return () =>
      window.removeEventListener("canvas:simulation-time", onSimulationTime);
  }, []);

  useEffect(() => {
    const animation = mathDefinition.animation;
    if (!mathOpen || !mathPreviewEnabled || !simulationPlaying || !animation)
      return;
    let frame = 0;
    let previous = 0;
    let lastUpdate = 0;
    const tick = (timestamp: number) => {
      if (!previous) previous = timestamp;
      const delta = Math.min(0.1, (timestamp - previous) / 1000);
      previous = timestamp;
      const next = simulationTimeRef.current + delta * animation.speed;
      const time = animation.loop
        ? next % animation.duration
        : Math.min(next, animation.duration);
      simulationTimeRef.current = time;
      if (timestamp - lastUpdate >= 33) {
        lastUpdate = timestamp;
        setSimulationTime(time);
      }
      if (!animation.loop && next >= animation.duration) {
        setSimulationPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [
    mathOpen,
    mathPreviewEnabled,
    simulationPlaying,
    mathDefinition.animation,
  ]);

  const openVectorDialog = (mode: "generate" | "improve") => {
    if (
      mode === "improve" &&
      !cleanupRef.current?.getSelectedShapesInfo().length
    ) {
      addNotification("info", "Select one or more elements to improve.");
      return;
    }
    vectorRequestRef.current += 1;
    setVectorAiBusy(false);
    setVectorPrompt(
      mode === "generate"
        ? "Create a clear editable vector illustration of: "
        : "Improve the selected content while preserving its meaning and visual intent.",
    );
    setIncludeSelectionScreenshot(false);
    setVectorDialogMode(mode);
  };

  const discardVectorPreview = () => {
    cleanupRef.current?.previewGeneratedElements(null);
    setVectorPreview([]);
  };

  const closeVectorDialog = () => {
    vectorRequestRef.current += 1;
    setVectorAiBusy(false);
    discardVectorPreview();
    setVectorDialogMode(null);
  };

  const requestVectorContent = async () => {
    const controls = cleanupRef.current;
    if (!controls || !roomId) {
      addNotification(
        "error",
        "Canvas or room is not ready for AI generation.",
      );
      return;
    }
    const selected =
      vectorDialogMode === "improve" ? controls.getSelectedShapesInfo() : [];
    if (vectorDialogMode === "improve" && !selected.length) {
      addNotification("info", "Select one or more elements to improve.");
      return;
    }
    const prompt = vectorPrompt.trim();
    if (!prompt || prompt.length > 4000) {
      addNotification("error", "Enter a prompt of up to 4000 characters.");
      return;
    }

    setVectorAiBusy(true);
    const requestId = ++vectorRequestRef.current;
    try {
      const form = new FormData();
      form.append("roomId", String(roomId));
      form.append("prompt", prompt);
      if (vectorDialogMode === "improve") {
        const context = selected.map(({ shape, bounds }) => {
          const {
            id: _id,
            src: _src,
            ...element
          } = shape as Shape & { src?: string };
          return { element, bounds };
        });
        const serialized = JSON.stringify(context);
        if (serialized.length > 55_000)
          throw new Error(
            "Selected content is too large to send for improvement.",
          );
        form.append("context", serialized);
        if (includeSelectionScreenshot) {
          const screenshot = await controls.captureSelectedAreaBlob();
          if (!screenshot)
            throw new Error(
              "Could not capture the selected region screenshot.",
            );
          form.append("image", screenshot, "selection.png");
        }
      }
      const endpoint =
        vectorDialogMode === "improve" ? "improve/vector" : "generate/vector";
      if (requestId !== vectorRequestRef.current) return;
      const response = await axios.post(`${BACKEND_URL}/api/${endpoint}`, form);
      if (requestId !== vectorRequestRef.current) return;
      const data = response.data as
        | {
            kind: "elements";
            elements: Array<Record<string, unknown>>;
            warnings?: string[];
          }
        | { kind: "svg"; svg: string }
        | { kind: "math"; definition: MathDefinition };
      let elements: CanvasElement[];
      let compilationWarnings: string[] = [];
      if (data.kind === "elements") {
        compilationWarnings = data.warnings ?? [];
        elements = data.elements.map(
          (element) =>
            ({ ...element, id: crypto.randomUUID() }) as CanvasElement,
        );
      } else if (data.kind === "svg") {
        const compiled = compileSvg(data.svg);
        elements = compiled.elements;
        compilationWarnings = compiled.warnings;
      } else if (data.kind === "math") {
        elements = [
          {
            id: crypto.randomUUID(),
            type: "mathematical",
            x: 0,
            y: 0,
            definition: data.definition,
            strokeColor,
            strokeWidth,
          } as CanvasElement,
        ];
      } else {
        throw new Error("AI returned an unsupported vector response.");
      }
      const prepared = controls.prepareGeneratedElements(elements);
      controls.previewGeneratedElements(prepared);
      setVectorPreview(prepared);
      addNotification(
        "success",
        `Preview ready: ${prepared.length} editable element${prepared.length === 1 ? "" : "s"}.${compilationWarnings.length ? ` ${compilationWarnings.join(" ")}` : ""}`,
      );
    } catch (error) {
      addNotification(
        "error",
        error instanceof Error ? error.message : "AI vector generation failed.",
      );
    } finally {
      if (requestId === vectorRequestRef.current) setVectorAiBusy(false);
    }
  };

  const acceptVectorPreview = () => {
    if (!vectorPreview.length) return;
    if (!cleanupRef.current?.insertGeneratedElements(vectorPreview)) {
      addNotification(
        "error",
        "Generated content could not be saved. Your original selection was kept.",
      );
      return;
    }
    vectorRequestRef.current += 1;
    setVectorDialogMode(null);
    setVectorPreview([]);
    addNotification("success", "Generated elements inserted and synchronized.");
  };

  useEffect(() => {
    strokeColorRef.current = strokeColor;
  }, [strokeColor]);

  useEffect(() => {
    strokeWidthRef.current = strokeWidth;
  }, [strokeWidth]);

  // State to toggle the settings panel.
  const [showSettings, setShowSettings] = useState(false);

  // Define the eraser size (in pixels)
  const eraserSize = strokeWidth * 10;

  // Handle window resize and set canvas dimensions.
  useEffect(() => {
    if (typeof window !== "undefined") {
      const updateDimensions = () => {
        setDimensions({ width: window.innerWidth, height: window.innerHeight });
      };
      updateDimensions();
      window.addEventListener("resize", updateDimensions);
      return () => window.removeEventListener("resize", updateDimensions);
    }
  }, []);

  // Sync mode state with modeRef.
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  // Keep the engine alive while the collaboration socket reconnects.
  useEffect(() => {
    cleanupRef.current?.setSocket(socket);
  }, [socket]);

  useEffect(() => {
    try {
      const token = localStorage.getItem("authorization");
      const payload = token?.split(".")[1];
      if (payload) {
        const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
        const decoded = JSON.parse(
          atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")),
        );
        if (Number.isSafeInteger(decoded.id)) {
          currentUserIdRef.current = decoded.id;
          setCurrentUserId(decoded.id);
        }
      }
    } catch {
      // The server remains the authority; this ID is only used to hide our own cursor.
    }
    const onConnection = (event: Event) => {
      const detail = (
        event as CustomEvent<{ connection: string; pending: number }>
      ).detail;
      setConnectionStatus(detail.connection);
      setPendingSaves(detail.pending);
    };
    const onPresence = (event: Event) => {
      const data = (event as CustomEvent<any>).detail;
      if (data.userId === currentUserIdRef.current) return;
      setCollaborators((current) => {
        if (data.type === "presence:leave" || data.presence?.active === false)
          return current.filter((user) => user.userId !== data.userId);
        if (!Number.isFinite(data.userId)) return current;
        const user = {
          userId: data.userId,
          name: String(data.presence?.name ?? `User ${data.userId}`),
          color: String(data.presence?.color ?? "#818cf8"),
          ...(Number.isFinite(data.presence?.x) ? { x: data.presence.x } : {}),
          ...(Number.isFinite(data.presence?.y) ? { y: data.presence.y } : {}),
        };
        return [
          ...current.filter((candidate) => candidate.userId !== user.userId),
          user,
        ];
      });
    };
    window.addEventListener("canvas:connection-status", onConnection);
    window.addEventListener("canvas:remote-presence", onPresence);
    return () => {
      window.removeEventListener("canvas:connection-status", onConnection);
      window.removeEventListener("canvas:remote-presence", onPresence);
    };
  }, []);

  // Initialize the engine once. Socket replacement only updates its adapter.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !socket || canvasInitStartedRef.current) return;
    canvasInitStartedRef.current = true;
    canvasAliveRef.current = true;
    void initDraw(
      canvas,
      modeRef,
      strokeColorRef,
      strokeWidthRef,
      socket,
      params,
      setAiResponse,
    )
      .then((controls) => {
        if (!canvasAliveRef.current) {
          controls.cleanup();
          return;
        }
        cleanupRef.current = controls;
        if (latestSocketRef.current !== socket)
          controls.setSocket(latestSocketRef.current);
      })
      .catch(() => {
        canvasInitStartedRef.current = false;
        if (canvasAliveRef.current) {
          setConnectionStatus("reconnecting");
          window.setTimeout(() => {
            if (canvasAliveRef.current)
              setCanvasInitRetry((attempt) => attempt + 1);
          }, 1000);
        }
      });
  }, [canvasInitRetry, params, socket]);

  useEffect(
    () => () => {
      canvasAliveRef.current = false;
      cleanupRef.current?.cleanup();
      cleanupRef.current = undefined;
    },
    [],
  );

  // Update the eraser cursor position.
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (
        (mode === "eraser" || mode === "precision-eraser") &&
        eraserCursorRef.current
      ) {
        eraserCursorRef.current.style.left = `${e.clientX - eraserSize / 2}px`;
        eraserCursorRef.current.style.top = `${e.clientY - eraserSize / 2}px`;
        eraserCursorRef.current.style.display = "block";
      } else if (eraserCursorRef.current) {
        eraserCursorRef.current.style.display = "none";
      }
    };
    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [mode, eraserSize]);

  useEffect(() => {
    const onPersistenceError = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      addNotification("error", detail || "Canvas change was not saved.");
    };
    window.addEventListener("canvas:persistence-error", onPersistenceError);
    return () =>
      window.removeEventListener(
        "canvas:persistence-error",
        onPersistenceError,
      );
  }, [addNotification]);

  if (!dimensions) return null;

  // Basic color swatches for quick selection.
  const basicColors = [
    "#ffffff",
    "#ff4d4d",
    "#4dff4d",
    "#4d9fff",
    "#ffeb3b",
    "#ff66ff",
    "#00e5ff",
  ];

  function deleteAllContent() {
    if (!cleanupRef.current?.clearCanvas()) {
      addNotification("error", "Canvas could not be cleared or saved.");
      return;
    }
    addNotification("success", "Canvas cleared.");
  }

  const minimap = (() => {
    if (!viewport) return null;
    const zoom = Math.max(0.001, viewport.zoom);
    const visible = {
      minX: -viewport.offsetX / zoom,
      minY: -viewport.offsetY / zoom,
      maxX: (viewport.width - viewport.offsetX) / zoom,
      maxY: (viewport.height - viewport.offsetY) / zoom,
    };
    const world = {
      minX: Math.min(viewport.content?.minX ?? visible.minX, visible.minX),
      minY: Math.min(viewport.content?.minY ?? visible.minY, visible.minY),
      maxX: Math.max(viewport.content?.maxX ?? visible.maxX, visible.maxX),
      maxY: Math.max(viewport.content?.maxY ?? visible.maxY, visible.maxY),
    };
    const worldWidth = Math.max(1, world.maxX - world.minX);
    const worldHeight = Math.max(1, world.maxY - world.minY);
    const scale = Math.min(204 / worldWidth, 104 / worldHeight);
    const mapWidth = worldWidth * scale;
    const mapHeight = worldHeight * scale;
    const originX = (220 - mapWidth) / 2;
    const originY = (120 - mapHeight) / 2;
    const point = (x: number, y: number) => ({
      x: originX + (x - world.minX) * scale,
      y: originY + (y - world.minY) * scale,
    });
    const rect = (bounds: CanvasViewport["content"]) => {
      if (!bounds) return null;
      const a = point(bounds.minX, bounds.minY);
      const b = point(bounds.maxX, bounds.maxY);
      return {
        x: a.x,
        y: a.y,
        width: Math.max(1.2, b.x - a.x),
        height: Math.max(1.2, b.y - a.y),
      };
    };
    const visibleRect = rect(visible)!;
    const centerAt = (event: React.PointerEvent<SVGSVGElement>) => {
      const bounds = event.currentTarget.getBoundingClientRect();
      const x = ((event.clientX - bounds.left) / bounds.width) * 220;
      const y = ((event.clientY - bounds.top) / bounds.height) * 120;
      cleanupRef.current?.setViewportCenter(
        world.minX + (x - originX) / scale,
        world.minY + (y - originY) / scale,
      );
    };
    return { visibleRect, rect, centerAt, items: viewport.items };
  })();

  return (
    <div className="relative">
      <div className="fixed left-16 top-4 z-40 flex items-center gap-2 rounded-full border border-gray-700 bg-gray-900/90 px-3 py-1.5 text-xs text-gray-200 shadow-lg">
        <span
          className={`h-2 w-2 rounded-full ${connectionStatus === "connected" ? "bg-emerald-400" : "bg-amber-400"}`}
        />
        <span>
          {connectionStatus === "connected" ? "Connected" : "Reconnecting"}
        </span>
        <span className="text-gray-400">
          {pendingSaves ? `Saving ${pendingSaves}` : "Saved"}
        </span>
        {collaborators
          .filter((user) => user.userId !== currentUserId)
          .map((user) => (
            <span
              key={user.userId}
              title={user.name}
              className="flex h-6 w-6 items-center justify-center rounded-full font-semibold text-black"
              style={{ backgroundColor: user.color }}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
      </div>
      {collaborators
        .filter((user) => user.userId !== currentUserId)
        .filter((user) => user.x !== undefined && user.y !== undefined)
        .map((user) => {
          const bounds = canvasRef.current?.getBoundingClientRect();
          if (!bounds || !viewport) return null;
          const x = bounds.left + viewport.offsetX + user.x! * viewport.zoom;
          const y = bounds.top + viewport.offsetY + user.y! * viewport.zoom;
          return (
            <div
              key={`cursor-${user.userId}`}
              className="pointer-events-none fixed z-30"
              style={{ left: x, top: y, color: user.color }}
            >
              <svg
                width="18"
                height="22"
                viewBox="0 0 18 22"
                aria-hidden="true"
              >
                <path
                  d="M1 1v17l5-5 3 7 3-1-3-7h7L1 1Z"
                  fill={user.color}
                  stroke="white"
                  strokeWidth="1.2"
                />
              </svg>
              <span
                className="ml-3 rounded px-1.5 py-0.5 text-[11px] text-white"
                style={{ backgroundColor: user.color }}
              >
                {user.name}
              </span>
            </div>
          );
        })}
      {/* AI Response Overlay at Bottom Right */}
      {aiResponse && (
        <div className="fixed right-0 bottom-0 z-50 bg-gray-800 p-6 rounded-lg shadow-lg max-w-md w-full m-4">
          {/* Cross Button to Dismiss */}
          <button
            onClick={() => setAiResponse(null)}
            className="absolute top-2 right-2 text-gray-300 hover:text-white"
          >
            <X size={24} />
          </button>
          <pre className="text-white whitespace-pre-wrap">
            {formatAIResponse(aiResponse)}
          </pre>
        </div>
      )}
      {vectorDialogMode && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vector-ai-title"
        >
          <div className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-xl border border-gray-700 bg-gray-900 p-5 text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="vector-ai-title" className="text-lg font-semibold">
                {vectorDialogMode === "generate"
                  ? "Generate editable canvas content"
                  : "Improve selected elements"}
              </h2>
              <button
                aria-label="Close and discard preview"
                className="rounded p-1 hover:bg-gray-800"
                onClick={() => {
                  closeVectorDialog();
                }}
              >
                <X size={20} />
              </button>
            </div>
            <label className="mb-1 block text-sm" htmlFor="vector-ai-prompt">
              Prompt
            </label>
            <textarea
              id="vector-ai-prompt"
              value={vectorPrompt}
              maxLength={4000}
              onChange={(event) => setVectorPrompt(event.target.value)}
              className="min-h-24 w-full rounded border border-gray-700 bg-gray-800 p-2 text-sm"
              placeholder="Describe the diagram, illustration, mathematical art, or simulation."
            />
            {vectorDialogMode === "improve" && (
              <label className="mt-3 flex items-center gap-2 text-sm text-gray-300">
                <input
                  type="checkbox"
                  checked={includeSelectionScreenshot}
                  onChange={(event) =>
                    setIncludeSelectionScreenshot(event.target.checked)
                  }
                />
                Include a temporary screenshot of the selection as visual
                context
              </label>
            )}
            {vectorPreview.length > 0 && (
              <p className="mt-3 rounded bg-indigo-950/60 p-2 text-sm text-indigo-200">
                {vectorPreview.length} editable element
                {vectorPreview.length === 1 ? "" : "s"} previewed locally. The
                original selection is unchanged until insertion.
              </p>
            )}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {vectorPreview.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={vectorAiBusy}
                    className="rounded bg-gray-800 px-3 py-2 text-sm hover:bg-gray-700 disabled:opacity-50"
                    onClick={discardVectorPreview}
                  >
                    Discard preview
                  </button>
                  <button
                    type="button"
                    disabled={vectorAiBusy}
                    className="rounded bg-indigo-800 px-3 py-2 text-sm hover:bg-indigo-700 disabled:opacity-50"
                    onClick={acceptVectorPreview}
                  >
                    Accept and insert
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={vectorAiBusy}
                className="rounded bg-indigo-600 px-3 py-2 text-sm font-medium hover:bg-indigo-500 disabled:opacity-50"
                onClick={() => void requestVectorContent()}
              >
                {vectorAiBusy
                  ? "Generating…"
                  : vectorPreview.length
                    ? "Regenerate"
                    : vectorDialogMode === "improve"
                      ? "Preview improvement"
                      : "Generate preview"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Toggle Settings Button */}
      <button
        onClick={() => setShowSettings(!showSettings)}
        className="absolute z-30 top-4 left-4 p-2 rounded-full bg-gray-800 text-gray-300 hover:bg-indigo-600 hover:text-white transition-colors duration-200"
      >
        <SettingsIcon size={24} />
      </button>
      <section className="fixed bottom-4 left-4 z-40 w-[260px] rounded-xl border border-gray-700 bg-gray-900/95 p-3 text-gray-200 shadow-xl backdrop-blur">
        <svg
          viewBox="0 0 220 120"
          className="h-[130px] w-full touch-none rounded-lg bg-black/70"
          role="img"
          aria-label="Canvas minimap. Drag to move the viewport."
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            minimap?.centerAt(event);
          }}
          onPointerMove={(event) => {
            if (event.buttons) minimap?.centerAt(event);
          }}
        >
          {minimap?.items.map((bounds, index) => {
            const rect = minimap.rect(bounds);
            return rect ? (
              <rect
                key={index}
                {...rect}
                rx="0.8"
                fill="#8892a6"
                opacity="0.65"
              />
            ) : null;
          })}
          {minimap && (
            <rect
              {...minimap.visibleRect}
              rx="1.5"
              fill="#6366f1"
              fillOpacity="0.12"
              stroke="#818cf8"
              strokeWidth="1.5"
            />
          )}
        </svg>
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-gray-800 px-1">
            <button
              title="Zoom out"
              aria-label="Zoom out"
              className="rounded p-1.5 hover:bg-gray-700"
              onClick={() => cleanupRef.current?.zoomBy(1 / 1.2)}
            >
              <ZoomOut size={16} />
            </button>
            <button
              title="Reset zoom to 100%"
              className="min-w-12 px-1 text-sm tabular-nums hover:text-white"
              onClick={() => {
                const collaborator = collaborators.find(
                  (user) =>
                    user.userId !== currentUserId &&
                    user.x !== undefined &&
                    user.y !== undefined,
                );
                cleanupRef.current?.resetView(
                  collaborator
                    ? { x: collaborator.x!, y: collaborator.y! }
                    : undefined,
                );
              }}
            >
              {Math.round((viewport?.zoom ?? 1) * 100)}%
            </button>
            <button
              title="Zoom in"
              aria-label="Zoom in"
              className="rounded p-1.5 hover:bg-gray-700"
              onClick={() => cleanupRef.current?.zoomBy(1.2)}
            >
              <ZoomIn size={16} />
            </button>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-gray-800 px-1">
            <button
              title="Undo"
              aria-label="Undo"
              className="rounded p-1.5 hover:bg-gray-700"
              onClick={() => cleanupRef.current?.runCanvasCommand("undo")}
            >
              <Undo2 size={16} />
            </button>
            <button
              title="Redo"
              aria-label="Redo"
              className="rounded p-1.5 hover:bg-gray-700"
              onClick={() => cleanupRef.current?.runCanvasCommand("redo")}
            >
              <Redo2 size={16} />
            </button>
          </div>
        </div>
      </section>
      <div className="absolute z-30 top-4 right-4 gap-3 flex items-center">
        <button
          onClick={() => openVectorDialog("generate")}
          className="flex items-center gap-1 rounded-full border border-gray-700 bg-gray-800 px-3 py-1 font-bold text-gray-300 shadow-md transition-colors hover:bg-indigo-600 hover:text-white"
        >
          Generate <Play size={14} />
        </button>
        <button
          onClick={() => openVectorDialog("improve")}
          className="flex items-center gap-1 rounded-full border border-gray-700 bg-gray-800 px-3 py-1 font-bold text-gray-300 shadow-md transition-colors hover:bg-indigo-600 hover:text-white"
        >
          Improve <Play size={14} />
        </button>
        <button
          onClick={() => handleSend()}
          className={`${runningAi ? "bg-gray-900" : "bg-gray-800 hover:bg-indigo-600 hover:text-white"} border border-gray-700 shadow-md font-bold px-3 py-1 gap-1 flex items-center rounded-full  text-gray-300 transition-colors duration-200`}
        >
          <div>{runningAi ? "Solving..." : "Solve"}</div>
          {!runningAi && <Play size={14} />}
        </button>
        <button
          onClick={() => router.push("/Dashboard")}
          className=" p-2 rounded-full  bg-gray-800 text-gray-300 hover:bg-indigo-600 hover:text-white transition-colors duration-200"
        >
          <LogOut size={18} />
        </button>
      </div>

      {/* Dynamic Settings Panel */}
      {showSettings && (
        <div className="fixed z-50 top-16 bottom-52 left-4 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain p-4 bg-gray-900 border border-gray-700 rounded-lg shadow-lg text-white">
          <h2 className="mb-4 text-xl font-bold">Stroke Settings</h2>
          <input
            ref={svgFileInputRef}
            type="file"
            accept=".svg,image/svg+xml"
            className="hidden"
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              try {
                const compiled = compileSvg(await file.text());
                const elements = compiled.elements;
                if (!cleanupRef.current?.importSvgElements(elements))
                  throw new Error("SVG import could not be saved");
                addNotification(
                  "success",
                  `Imported ${elements.length} SVG elements.${compiled.warnings.length ? ` ${compiled.warnings.join(" ")}` : ""}`,
                );
              } catch (error) {
                addNotification(
                  "error",
                  error instanceof Error ? error.message : "SVG import failed",
                );
              }
            }}
          />
          <div className="mb-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="rounded bg-gray-800 px-2 py-1 text-xs hover:bg-indigo-600"
              onClick={() => svgFileInputRef.current?.click()}
            >
              Import SVG
            </button>
            <button
              type="button"
              className="rounded bg-gray-800 px-2 py-1 text-xs hover:bg-indigo-600"
              onClick={() => {
                try {
                  const blob = new Blob(
                    [cleanupRef.current?.exportSvgSelection() ?? ""],
                    { type: "image/svg+xml" },
                  );
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "sketchwiz.svg";
                  link.click();
                  URL.revokeObjectURL(url);
                } catch (error) {
                  addNotification(
                    "error",
                    error instanceof Error
                      ? error.message
                      : "SVG export failed",
                  );
                }
              }}
            >
              Export SVG
            </button>
          </div>
          {mathOpen && (
            <section className="mb-4 rounded border border-gray-700 p-2">
              <h3 className="mb-2 font-semibold">Math plot</h3>
              <select
                className="mb-2 w-full rounded bg-gray-800 p-1"
                onChange={(event) => {
                  const preset = MATH_PRESETS[event.target.value];
                  if (preset) {
                    setSimulationPlaying(false);
                    updateSimulationTime(0);
                    updateMathDefinition(() => ({
                      ...preset,
                      variables: { ...preset.variables, a: 1 },
                      settings: { ...preset.settings },
                    }));
                  }
                }}
              >
                <option value="">Custom expression</option>
                {Object.keys(MATH_PRESETS).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Simulation preset"
                className="mb-2 w-full rounded bg-gray-800 p-1"
                defaultValue=""
                onChange={(event) => {
                  const preset = SIMULATION_PRESETS[event.target.value];
                  if (preset) {
                    setSimulationPlaying(false);
                    updateSimulationTime(0);
                    updateMathDefinition(() => structuredClone(preset));
                  }
                }}
              >
                <option value="">Choose simulation preset</option>
                {Object.keys(SIMULATION_PRESETS).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                className="mb-2 w-full rounded bg-gray-800 p-1"
                value={mathDefinition.mode}
                onChange={(event) =>
                  setMathMode(event.target.value as MathDefinition["mode"])
                }
              >
                {(
                  ["cartesian", "polar", "parametric", "implicit"] as const
                ).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              {Array.from(
                { length: mathDefinition.mode === "parametric" ? 2 : 1 },
                (_, i) => (
                  <input
                    key={i}
                    value={mathDefinition.expressions[i] ?? ""}
                    onChange={(event) =>
                      setMathExpression(i, event.target.value)
                    }
                    className="mb-2 w-full rounded bg-gray-800 p-1 text-sm"
                    placeholder={i ? "y(t)" : "Expression"}
                    aria-label={
                      i ? "Parametric y(t) expression" : "Math expression"
                    }
                  />
                ),
              )}
              <div className="grid grid-cols-2 gap-1">
                <input
                  aria-label="Domain minimum"
                  type="number"
                  value={mathDefinition.domain[0]}
                  onChange={(event) =>
                    updateMathDefinition((current) => ({
                      ...current,
                      domain: [Number(event.target.value), current.domain[1]],
                    }))
                  }
                  className="min-w-0 rounded bg-gray-800 p-1 text-xs"
                />
                <input
                  aria-label="Domain maximum"
                  type="number"
                  value={mathDefinition.domain[1]}
                  onChange={(event) =>
                    updateMathDefinition((current) => ({
                      ...current,
                      domain: [current.domain[0], Number(event.target.value)],
                    }))
                  }
                  className="min-w-0 rounded bg-gray-800 p-1 text-xs"
                />
              </div>
              {Object.entries(mathDefinition.variables).map(([name, value]) => (
                <div key={name}>
                  <label className="mt-2 block text-xs">
                    Parameter {name}: {value}
                  </label>
                  <input
                    aria-label={`Parameter ${name}`}
                    type="range"
                    min="-20"
                    max="20"
                    step="0.1"
                    value={value}
                    onChange={(event) =>
                      updateMathDefinition((current) => ({
                        ...current,
                        variables: {
                          ...current.variables,
                          [name]: Number(event.target.value),
                        },
                      }))
                    }
                    className="w-full"
                  />
                </div>
              ))}
              <div className="flex gap-2 text-xs">
                <label>
                  <input
                    type="checkbox"
                    checked={!!mathDefinition.settings.axes}
                    onChange={(event) =>
                      updateMathDefinition((current) => ({
                        ...current,
                        settings: {
                          ...current.settings,
                          axes: event.target.checked,
                        },
                      }))
                    }
                  />{" "}
                  Axes
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={!!mathDefinition.settings.grid}
                    onChange={(event) =>
                      updateMathDefinition((current) => ({
                        ...current,
                        settings: {
                          ...current.settings,
                          grid: event.target.checked,
                        },
                      }))
                    }
                  />{" "}
                  Grid
                </label>
              </div>
              {mathDefinition.animation && (
                <div className="mt-2 space-y-2 rounded border border-gray-700 p-2 text-xs">
                  <p className="font-medium">
                    {mathDefinition.animation.name ?? "Simulation"}
                  </p>
                  {SIMULATION_ASSUMPTIONS[
                    mathDefinition.animation.name ?? ""
                  ] && (
                    <p className="text-gray-400">
                      {
                        SIMULATION_ASSUMPTIONS[
                          mathDefinition.animation.name ?? ""
                        ]
                      }
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="flex-1 rounded bg-gray-800 p-1"
                      onClick={() => {
                        const selected =
                          !mathPreviewEnabled &&
                          (cleanupRef.current?.controlSelectedSimulation(
                            "play",
                          ) ??
                            false);
                        setSimulationPlaying(true);
                        setMathPreviewEnabled(!selected);
                      }}
                    >
                      Play
                    </button>
                    <button
                      type="button"
                      className="flex-1 rounded bg-gray-800 p-1"
                      onClick={() => {
                        if (!mathPreviewEnabled)
                          cleanupRef.current?.controlSelectedSimulation(
                            "pause",
                          );
                        setSimulationPlaying(false);
                      }}
                    >
                      Pause
                    </button>
                    <button
                      type="button"
                      className="flex-1 rounded bg-gray-800 p-1"
                      onClick={() => {
                        const selected =
                          !mathPreviewEnabled &&
                          (cleanupRef.current?.controlSelectedSimulation(
                            "restart",
                          ) ??
                            false);
                        updateSimulationTime(0);
                        setSimulationPlaying(true);
                        setMathPreviewEnabled(!selected);
                      }}
                    >
                      Restart
                    </button>
                  </div>
                  <label className="block">
                    Timeline: {simulationTime.toFixed(2)}s
                  </label>
                  <input
                    aria-label="Simulation timeline"
                    type="range"
                    min="0"
                    max={mathDefinition.animation.duration}
                    step="0.01"
                    value={Math.min(
                      simulationTime,
                      mathDefinition.animation.duration,
                    )}
                    onChange={(event) => {
                      const time = Number(event.target.value);
                      updateSimulationTime(time);
                      setSimulationPlaying(false);
                      const selected =
                        !mathPreviewEnabled &&
                        (cleanupRef.current?.controlSelectedSimulation(
                          "seek",
                          time,
                        ) ??
                          false);
                      setMathPreviewEnabled(!selected);
                    }}
                    className="w-full"
                  />
                  <label className="flex items-center justify-between">
                    Loop
                    <input
                      type="checkbox"
                      checked={mathDefinition.animation.loop}
                      onChange={(event) =>
                        updateMathDefinition((current) => ({
                          ...current,
                          animation: current.animation
                            ? {
                                ...current.animation,
                                loop: event.target.checked,
                              }
                            : undefined,
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    Playback speed: {mathDefinition.animation.speed.toFixed(1)}×
                    <input
                      aria-label="Playback speed"
                      type="range"
                      min="0.25"
                      max="3"
                      step="0.25"
                      value={mathDefinition.animation.speed}
                      onChange={(event) =>
                        updateMathDefinition((current) => ({
                          ...current,
                          animation: current.animation
                            ? {
                                ...current.animation,
                                speed: Number(event.target.value),
                              }
                            : undefined,
                        }))
                      }
                      className="w-full"
                    />
                  </label>
                  <button
                    type="button"
                    className="w-full rounded bg-gray-800 p-1"
                    onClick={() => {
                      if (
                        !cleanupRef.current?.updateSelectedSimulation(
                          mathDefinition,
                        )
                      )
                        addNotification(
                          "info",
                          "Select an animated math object to apply these settings",
                        );
                      else
                        addNotification("success", "Simulation settings saved");
                    }}
                  >
                    Apply to selected simulation
                  </button>
                </div>
              )}
              {mathError && (
                <p className="mt-1 text-xs text-red-300">{mathError}</p>
              )}
              <button
                type="button"
                className="mt-2 w-full rounded bg-indigo-700 p-1 text-sm"
                onClick={() => {
                  try {
                    if (
                      cleanupRef.current?.addMathematicalElement(mathDefinition)
                    ) {
                      setMathError("");
                      setSimulationPlaying(false);
                      updateSimulationTime(0);
                      setMathPreviewEnabled(false);
                    }
                  } catch (error) {
                    setMathError(
                      error instanceof Error
                        ? error.message
                        : "Invalid expression",
                    );
                  }
                }}
              >
                Insert plot
              </button>
              <button
                type="button"
                className="mt-2 w-full rounded bg-gray-800 p-1 text-xs"
                onClick={() => {
                  if (cleanupRef.current?.convertSelectedMath())
                    addNotification(
                      "success",
                      "Converted selected plot to an editable vector path",
                    );
                  else
                    addNotification(
                      "info",
                      "Select a mathematical plot to convert",
                    );
                }}
              >
                Convert selected plot to vector
              </button>
            </section>
          )}
          <div className="mb-4">
            <label htmlFor="strokeWidth" className="block text-sm mb-1">
              Stroke Width: {strokeWidth}px
            </label>
            <input
              type="range"
              id="strokeWidth"
              min="1"
              max="10"
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(parseInt(e.target.value))}
              onPointerUp={() =>
                cleanupRef.current?.editSelectionStyle({ strokeWidth })
              }
              className="w-full"
            />
          </div>
          {mode !== "eraser" && mode !== "precision-eraser" && (
            <div>
              <div className="mb-4">
                <label htmlFor="strokeColor" className="block text-sm mb-1">
                  Choose Color:
                </label>
                <input
                  type="color"
                  id="strokeColor"
                  value={strokeColor}
                  onChange={(e) => {
                    setStrokeColor(e.target.value);
                    cleanupRef.current?.editSelectionStyle({
                      strokeColor: e.target.value,
                    });
                  }}
                  className="w-full h-10 p-0 border-none bg-gray-700"
                />
              </div>
              <div>
                <p className="text-sm mb-1">Basic Colors:</p>
                <div className="flex space-x-2">
                  {basicColors.map((col) => (
                    <button
                      key={col}
                      onClick={() => {
                        setStrokeColor(col);
                        cleanupRef.current?.editSelectionStyle({
                          strokeColor: col,
                        });
                      }}
                      style={{ backgroundColor: col }}
                      className={`w-6 h-6 rounded-full border border-gray-600 ${
                        strokeColor.toLowerCase() === col.toLowerCase()
                          ? "ring-2 ring-indigo-600"
                          : ""
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-3">
                <label htmlFor="fillColor" className="block text-sm mb-1">
                  Fill color:
                </label>
                <input
                  id="fillColor"
                  type="color"
                  value={fillColor}
                  onChange={(event) => {
                    setFillColor(event.target.value);
                    cleanupRef.current?.editSelectionStyle({
                      fillColor: event.target.value,
                    });
                  }}
                  className="w-full h-8 bg-gray-700"
                />
              </div>
              <div className="mt-3">
                <label htmlFor="elementOpacity" className="block text-sm mb-1">
                  Selected opacity: {Math.round(elementOpacity * 100)}%
                </label>
                <input
                  id="elementOpacity"
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={elementOpacity}
                  onChange={(event) =>
                    setElementOpacity(Number(event.target.value))
                  }
                  onPointerUp={() =>
                    cleanupRef.current?.editSelectionStyle({
                      opacity: elementOpacity,
                    })
                  }
                  className="w-full"
                />
              </div>
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[
              ["undo", "Undo"],
              ["redo", "Redo"],
              ["group", "Group"],
              ["ungroup", "Ungroup"],
              ["backward", "Backward"],
              ["forward", "Forward"],
              ["back", "Send to back"],
              ["front", "Bring to front"],
            ].map(([command, label]) => (
              <button
                key={command}
                type="button"
                onClick={() =>
                  cleanupRef.current?.runCanvasCommand(
                    command as
                      | "undo"
                      | "redo"
                      | "group"
                      | "ungroup"
                      | "front"
                      | "back"
                      | "forward"
                      | "backward",
                  )
                }
                className="rounded bg-gray-800 px-2 py-1 text-xs hover:bg-indigo-600"
              >
                {label}
              </button>
            ))}
          </div>
          {(roomRole === "OWNER" ||
            (roomOwnerId !== null && roomOwnerId === currentUserId)) && (
            <button
              type="button"
              onClick={deleteAllContent}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded border border-red-700/70 bg-red-950/60 px-3 py-2 text-sm text-red-200 hover:bg-red-900"
            >
              <Trash size={16} />
              Clear canvas
            </button>
          )}
        </div>
      )}

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        width={dimensions.width}
        height={dimensions.height}
        className="fixed inset-0 z-0 bg-black"
        style={{ width: "100vw", height: "100dvh", backgroundColor: "#000" }}
      />
      {/* Eraser Cursor Overlay */}
      <div
        ref={eraserCursorRef}
        style={{
          position: "fixed",
          width: `${eraserSize}px`,
          height: `${eraserSize}px`,
          border: "1px solid white",
          backgroundColor: "white",
          borderRadius: "50%",
          pointerEvents: "none",
          display: "none",
          zIndex: 20,
        }}
      />
      {/* Drawing Mode Toolbar */}
      <div className="absolute z-40 top-4 left-1/2 transform -translate-x-1/2 flex items-center space-x-3 px-4 py-2 rounded-full bg-gray-900 border border-gray-700 shadow-md">
        {[
          { name: "select", symbol: <img src={"/cursor.png"} /> },
          { name: "rect", symbol: <RectangleHorizontal /> },
          { name: "circle", symbol: <Circle /> },
          { name: "line", symbol: <Minus /> },
          { name: "arrow", symbol: <MoveRight /> },
          { name: "triangle", symbol: <Triangle /> },
          { name: "freehand", symbol: <Pencil /> },
          { name: "text", symbol: <TypeOutline /> },
          { name: "eraser", symbol: <Eraser /> },
          { name: "precision-eraser", symbol: <Scissors /> },
        ].map((shapeObj) => (
          <button
            key={shapeObj.name}
            title={
              shapeObj.name === "eraser"
                ? "Erase whole objects"
                : shapeObj.name === "precision-eraser"
                  ? "Erase part of freehand strokes"
                  : shapeObj.name
            }
            aria-label={
              shapeObj.name === "eraser"
                ? "Erase whole objects"
                : shapeObj.name === "precision-eraser"
                  ? "Erase part of freehand strokes"
                  : shapeObj.name
            }
            onClick={() => {
              setShowSettings(true);
              setMode(shapeObj.name as DrawingMode);
            }}
            className={`flex items-center justify-center w-10 h-10 rounded-full transition-colors duration-200 
              ${
                mode === shapeObj.name
                  ? "bg-indigo-600 text-white"
                  : "bg-gray-800 text-gray-300 hover:bg-indigo-600 hover:text-white"
              }`}
          >
            {shapeObj.symbol}
          </button>
        ))}
        <button
          type="button"
          title="Mathematical plot"
          aria-label="Mathematical plot"
          onClick={() => {
            setShowSettings(true);
            setMathPreviewEnabled(false);
            setMathOpen((open) => !open);
          }}
          className={`flex h-10 w-10 items-center justify-center rounded-full ${mathOpen ? "bg-indigo-600 text-white" : "bg-gray-800 text-gray-300 hover:bg-indigo-600"}`}
        >
          <Sigma size={20} />
        </button>
      </div>
    </div>
  );
};

export default Page;
