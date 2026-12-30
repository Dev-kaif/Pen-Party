"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import initDraw, { type CanvasControls } from "../../../Component/canvas Logic";
import type { SelectionInfo } from "../../../Component/canvas Logic/events";
import {
  isOverlayOpen,
  isTypingTarget,
} from "../../../Component/canvas Logic/keyboard";
import { isLight } from "@repo/canvas-engine";
import {
  DEFAULT_BACKGROUND,
  DEFAULT_STYLE,
  readBackground,
  type CanvasBackground,
  type CanvasStyle,
  type DrawingMode,
  type RoomRole,
  type ToolSettings,
} from "../../../Component/canvas Logic/types";
import { AiResult, parseAnalysis } from "../../../Component/canvas-ui/AiResult";
import { BackgroundPanel } from "../../../Component/canvas-ui/BackgroundPanel";
import {
  CollaboratorCursors,
  useCollaborators,
} from "../../../Component/canvas-ui/Collaborators";
import {
  Button,
  TooltipProvider,
  StatusBar,
} from "../../../Component/canvas-ui/controls";
import {
  apiErrorMessage,
  isAiQuotaError,
} from "../../../Component/canvas-ui/errors";
import { AiKeyDialog } from "../../../Component/canvas-ui/AiKeyDialog";
import {
  GeneratePanel,
  GenerationStatus,
} from "../../../Component/canvas-ui/GeneratePanel";
import {
  useGeneration,
  type AiTask,
} from "../../../Component/canvas-ui/useGeneration";
import { getOwnKey } from "../../../Component/ai/ownKey";
import { requestSolution } from "../../../Component/ai/requests";
import { useCanvasEvent } from "../../../Component/canvas-ui/hooks";
import { MathPanel } from "../../../Component/canvas-ui/MathPanel";
import { ContextMenu } from "../../../Component/canvas-ui/menus";
import { ShortcutsDialog } from "../../../Component/canvas-ui/ShortcutsDialog";
import { StylePanel } from "../../../Component/canvas-ui/StylePanel";
import { Toolbar } from "../../../Component/canvas-ui/Toolbar";
import { TopBar } from "../../../Component/canvas-ui/TopBar";
import { ViewControls } from "../../../Component/canvas-ui/ViewControls";
import { BACKEND_URL } from "../../../Component/Config";
import { getUserId } from "../../../Component/auth/session";
import axios, { isSignedOutError } from "../../../Component/axios";
import { useNotification } from "../../../Component/notification/notification";
import useSocket from "../../../Component/socket/useSocket";

type Room = { id: number; slug: string; role: RoomRole };
type SidePanel = "math" | "generate" | "improve" | "solution" | null;

const PREFERENCES_KEY = "sketchwiz:tools";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function CanvasPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const router = useRouter();
  const socket = useSocket();
  const { addNotification } = useNotification();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [room, setRoom] = useState<Room | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [controls, setControls] = useState<CanvasControls | null>(null);
  const [userId, setUserId] = useState<number | null>(null);
  const [connection, setConnection] = useState({
    connection: "reconnecting",
    pending: 0,
  });

  const [mode, setMode] = useState<DrawingMode>("select");
  const [style, setStyle] = useState<CanvasStyle>(DEFAULT_STYLE);
  const [settings, setSettings] = useState<ToolSettings>({
    eraserSize: 28,
    keepTool: false,
    drawSpeed: 1,
    background: DEFAULT_BACKGROUND,
  });
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [panel, setPanel] = useState<SidePanel>(null);
  const [stylePanelHeight, setStylePanelHeight] = useState(0);
  // Open while set. The reason is empty when the person asked for it.
  const [keyDialog, setKeyDialog] = useState<{ reason?: string } | null>(null);
  const openedByPlot = useRef(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [solution, setSolution] =
    useState<ReturnType<typeof parseAnalysis>>(null);
  const [solving, setSolving] = useState(false);
  const solveRequest = useRef<AbortController | null>(null);
  useEffect(() => () => solveRequest.current?.abort(), []);

  // The canvas reads these while drawing, without waiting for a render.
  const modeRef = useRef<DrawingMode>(mode);
  const styleRef = useRef(style);
  const settingsRef = useRef(settings);
  const socketRef = useRef(socket);
  const people = useCollaborators(userId);
  const readOnly = room?.role === "VIEWER";

  const showSolution = (message: unknown) => {
    const analysis = parseAnalysis(message);
    if (!analysis) return;
    setSolution(analysis);
    // What someone is writing stays open. The answer waits in a bar.
    setPanel((current) => current ?? "solution");
  };

  useCanvasEvent("tool-change", setMode);
  useCanvasEvent("selection", (next) => {
    setSelection(next);
    // Opened for a plot, so it goes away with it instead of starting a new one.
    if (!next.math && openedByPlot.current) {
      openedByPlot.current = false;
      setPanel((current) => (current === "math" ? null : current));
    }
  });
  useCanvasEvent("plot-click", () => {
    // A prompt someone is writing is not thrown away by a click.
    if (panel === "math" || panel === "generate" || panel === "improve") return;
    openedByPlot.current = true;
    setPanel("math");
  });
  useCanvasEvent("connection-status", setConnection);
  useCanvasEvent("context-menu", setMenu);
  useCanvasEvent("error", (message) => addNotification("error", message));
  useCanvasEvent("access-denied", () =>
    setFailure("You no longer have access to this canvas."),
  );

  const updateStyle = (change: Partial<CanvasStyle>) => {
    const next = { ...styleRef.current, ...change };
    styleRef.current = next;
    setStyle(next);
    savePreferences();
    controls?.editSelectionStyle(change);
  };
  const updateSettings = (change: Partial<ToolSettings>) => {
    const next = { ...settingsRef.current, ...change };
    settingsRef.current = next;
    setSettings(next);
    savePreferences();
    controls?.refreshSettings();
  };
  const updateBackground = (change: Partial<CanvasBackground>) => {
    const background = { ...settingsRef.current.background, ...change };
    updateSettings({ background });
  };
  const savePreferences = () => {
    try {
      localStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify({
          style: styleRef.current,
          settings: settingsRef.current,
        }),
      );
    } catch {
      // Not remembered when storage is blocked.
    }
  };

  useEffect(() => {
    setUserId(getUserId());
    try {
      const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "{}");
      styleRef.current = { ...DEFAULT_STYLE, ...saved.style };
      settingsRef.current = {
        ...settingsRef.current,
        ...saved.settings,
        background: readBackground(saved.settings?.background),
      };
      setStyle(styleRef.current);
      setSettings(settingsRef.current);
    } catch {
      // Keep the defaults.
    }
  }, []);

  // Find the room, then open its canvas. Temporary problems are retried.
  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let current: CanvasControls | null = null;
    let attempt = 0;
    const open = async () => {
      try {
        const { data } = await axios.get(
          `${BACKEND_URL}/api/room/slug/${encodeURIComponent(slug)}`,
        );
        if (stopped) return;
        const found: Room = {
          id: data.room.id,
          slug: data.room.slug,
          role: data.role,
        };
        setRoom(found);
        const created = await initDraw(canvasRef.current!, {
          modeRef,
          styleRef,
          settingsRef,
          socket: socketRef.current,
          room: found,
          onAiMessage: showSolution,
        });
        if (stopped) {
          created.cleanup();
          return;
        }
        current = created;
        // The socket may have connected while the drawing was loading.
        created.setSocket(socketRef.current);
        setControls(created);
      } catch (error) {
        if (stopped) return;
        const status = axios.isAxiosError(error)
          ? error.response?.status
          : undefined;
        if (isSignedOutError(error)) return;
        if (status === 404 || status === 403) {
          setFailure(
            "This canvas does not exist, or you do not have access to it.",
          );
          return;
        }
        if (attempt === 1)
          addNotification(
            "error",
            apiErrorMessage(error, "The canvas could not be loaded."),
          );
        retry = setTimeout(open, Math.min(15_000, 1000 * 2 ** attempt++));
      }
    };
    void open();
    return () => {
      stopped = true;
      clearTimeout(retry);
      current?.cleanup();
      setControls(null);
    };
  }, [slug, addNotification]);

  useEffect(() => {
    socketRef.current = socket;
    controls?.setSocket(socket);
  }, [socket, controls]);

  useEffect(() => {
    if (!controls) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (controls.hasUnsavedChanges()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [controls]);

  const openPanel = (next: SidePanel) => setPanel(next);
  const generations = [
    useGeneration("generate", controls, room?.id),
    useGeneration("improve", controls, room?.id),
  ];
  const aiTask: AiTask | null = solving
    ? "solve"
    : (generations.find(({ busy }) => busy)?.mode ?? null);
  const drawingAtRisk = generations.some(
    ({ busy, result }) => busy || result.length > 0,
  );
  useEffect(() => {
    if (!drawingAtRisk) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drawingAtRisk]);
  const toggleMath = () => {
    openedByPlot.current = false;
    // The preview can be dragged into place with the select tool.
    if (panel !== "math") controls?.setMode("select");
    setPanel(panel === "math" ? null : "math");
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.repeat ||
        isTypingTarget(event.target) ||
        isOverlayOpen()
      )
        return;
      if (event.key === "?") setShortcutsOpen(true);
      else if (readOnly || event.shiftKey) return;
      else if (event.key === "m") toggleMath();
      else if (event.key === "q")
        updateSettings({ keepTool: !settingsRef.current.keepTool });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  const solve = async () => {
    if (!controls || !room || aiTask) return;
    const abort = new AbortController();
    solveRequest.current = abort;
    setSolving(true);
    try {
      const image = await controls.captureImage(!!selection?.count, 2048);
      if (!image) {
        addNotification("info", "Draw or write something to solve first.");
        return;
      }
      const [result] = await requestSolution(room.id, image, abort.signal);
      if (abort.signal.aborted) return;
      if (!result) throw new Error("The AI found nothing to solve.");
      showSolution(result);
      const live = socketRef.current;
      if (live?.readyState === WebSocket.OPEN)
        live.send(
          JSON.stringify({
            type: "ai",
            roomId: room.id,
            message: JSON.stringify(result),
          }),
        );
    } catch (error) {
      if (abort.signal.aborted || isSignedOutError(error)) return;
      if (isAiQuotaError(error) && !getOwnKey()) {
        setKeyDialog({ reason: apiErrorMessage(error, "") });
        return;
      }
      addNotification(
        "error",
        apiErrorMessage(error, "Solving failed. Try again."),
      );
    } finally {
      if (solveRequest.current === abort) setSolving(false);
    }
  };

  const exportAs = async (format: "png" | "svg") => {
    if (!controls) return;
    try {
      const selectionOnly = !!selection?.count;
      const { background } = settingsRef.current;
      const blob =
        format === "png"
          ? await controls.captureImage(
              selectionOnly,
              undefined,
              background.color,
            )
          : new Blob([controls.exportSvg(selectionOnly, background.color)], {
              type: "image/svg+xml",
            });
      if (!blob) {
        addNotification("info", "There is nothing to export yet.");
        return;
      }
      download(blob, `${slug}.${format}`);
    } catch (error) {
      addNotification("error", apiErrorMessage(error, "The export failed."));
    }
  };

  const importSvg = (file: File) =>
    void controls?.insertFiles([
      file.type ? file : new File([file], file.name, { type: "image/svg+xml" }),
    ]);

  const light = isLight(settings.background.color);
  if (failure)
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#0d0d12] px-6 text-center text-zinc-100">
        <h1 className="text-xl font-semibold">Canvas unavailable</h1>
        <p className="max-w-sm text-sm text-zinc-400">{failure}</p>
        <Button tone="primary" onClick={() => router.push("/Dashboard")}>
          Back to your canvases
        </Button>
      </main>
    );

  return (
    <TooltipProvider delayDuration={450} skipDelayDuration={300}>
      <main
        style={{ backgroundColor: settings.background.color }}
        className="fixed inset-0 select-none overflow-hidden text-zinc-100 [color-scheme:dark]"
      >
        <canvas
          ref={canvasRef}
          aria-label="Drawing canvas"
          className="fixed inset-0 h-dvh w-screen touch-none"
        />
        <CollaboratorCursors people={people} />
        {!controls && (
          <p
            role="status"
            className="pointer-events-none fixed inset-0 flex items-center justify-center text-sm text-zinc-500"
          >
            Opening canvas…
          </p>
        )}
        <TopBar
          title={room?.slug ?? slug}
          connected={connection.connection === "connected"}
          pending={connection.pending}
          readOnly={readOnly}
          isOwner={room?.role === "OWNER"}
          ready={!!controls}
          people={people}
          hasSelection={!!selection?.count}
          aiTask={aiTask}
          openPanel={panel}
          stylePanelOpen={styleOpen}
          onBack={() => {
            if (
              !drawingAtRisk ||
              window.confirm(
                "Leave without your AI drawing? It is not on the canvas yet.",
              )
            )
              router.push("/Dashboard");
          }}
          onImport={importSvg}
          onExport={(format) => void exportAs(format)}
          onClear={() => {
            if (controls?.clearCanvas())
              addNotification(
                "success",
                "Canvas cleared. Undo brings it back.",
              );
          }}
          onBackground={() => setBackgroundOpen(true)}
          onShortcuts={() => setShortcutsOpen(true)}
          onGenerate={() => openPanel("generate")}
          onImprove={() => openPanel("improve")}
          onSolve={() => void solve()}
          onStopSolving={() => {
            solveRequest.current?.abort();
            setSolving(false);
          }}
          onOwnKey={() => setKeyDialog({})}
          onStylePanel={() => setStyleOpen((open) => !open)}
        />
        {!readOnly && controls && (
          <StylePanel
            mode={mode}
            style={style}
            selection={selection}
            eraserSize={settings.eraserSize}
            light={light}
            className={styleOpen ? "" : "max-md:hidden"}
            onStyle={updateStyle}
            onEraserSize={(eraserSize) => updateSettings({ eraserSize })}
            onCommand={(command) => controls.runCanvasCommand(command)}
            onHeight={setStylePanelHeight}
          />
        )}
        <Toolbar
          mode={mode}
          readOnly={readOnly}
          disabled={!controls}
          keepTool={settings.keepTool}
          mathOpen={panel === "math"}
          onMode={(next) => controls?.setMode(next)}
          onKeepTool={(keepTool) => updateSettings({ keepTool })}
          onMath={toggleMath}
          onFiles={(files) => void controls?.insertFiles(files)}
        />
        <ViewControls
          controls={controls}
          readOnly={readOnly}
          showHint={!panel}
          light={light}
          stylePanelHeight={stylePanelHeight}
        />

        {controls && room && (
          <>
            {panel === "math" && (
              <MathPanel
                controls={controls}
                selected={selection?.math ?? null}
                drawSpeed={settings.drawSpeed}
                onDrawSpeed={(drawSpeed) => updateSettings({ drawSpeed })}
                onClose={() => setPanel(null)}
              />
            )}
            {generations.map((generation) =>
              panel === generation.mode ? (
                <GeneratePanel
                  key={generation.mode}
                  generation={generation}
                  controls={controls}
                  waiting={!!aiTask && aiTask !== generation.mode}
                  onOwnKey={() => setKeyDialog({})}
                  onClose={() => {
                    generation.clearError();
                    setPanel(null);
                  }}
                />
              ) : null,
            )}
            <div className="pointer-events-none fixed left-1/2 top-[68px] z-30 flex -translate-x-1/2 flex-col items-center gap-2 md:top-4">
              {generations.map((generation) =>
                panel === generation.mode ? null : (
                  <GenerationStatus
                    key={generation.mode}
                    generation={generation}
                    onShow={() => openPanel(generation.mode)}
                  />
                ),
              )}
              {solution && panel !== "solution" && (
                <StatusBar
                  highlight
                  onShow={() => openPanel("solution")}
                  onDiscard={() => setSolution(null)}
                >
                  Your answer is ready
                </StatusBar>
              )}
            </div>
            {panel === "solution" && solution && (
              <AiResult
                analysis={solution}
                onClose={() => {
                  setPanel(null);
                  setSolution(null);
                }}
              />
            )}
            {menu && (
              <ContextMenu
                position={menu}
                selectionCount={selection?.count ?? 0}
                grouped={!!selection?.grouped}
                readOnly={readOnly}
                onCommand={(command) => controls.runCanvasCommand(command)}
                onExport={(format) => void exportAs(format)}
                onFit={() => controls.zoomToFit()}
                onClose={() => setMenu(null)}
              />
            )}
          </>
        )}
        {backgroundOpen && (
          <BackgroundPanel
            background={settings.background}
            onChange={updateBackground}
            onClose={() => setBackgroundOpen(false)}
          />
        )}
        {keyDialog && (
          <AiKeyDialog
            reason={keyDialog.reason}
            onClose={() => setKeyDialog(null)}
          />
        )}
        {shortcutsOpen && (
          <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />
        )}
      </main>
    </TooltipProvider>
  );
}
