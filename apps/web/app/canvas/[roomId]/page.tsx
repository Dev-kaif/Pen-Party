"use client";

import { suggestCommand } from "../../../Component/ai/suggest";
import { use, useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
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
  chosenBackground,
  themeBackground,
  type CanvasBackground,
  type CanvasStyle,
  type DrawingMode,
  type ToolSettings,
} from "../../../Component/canvas Logic/types";
import { Leaving } from "../../../Component/Leaving";
import { BackgroundPanel } from "../../../Component/canvas-ui/BackgroundPanel";
import {
  CollaboratorCursors,
  useCollaborators,
} from "../../../Component/canvas-ui/Collaborators";
import {
  TooltipProvider,
  StatusBar,
} from "../../../Component/canvas-ui/controls";
import { apiErrorMessage } from "../../../Component/canvas-ui/errors";
import { AiKeyDialog } from "../../../Component/canvas-ui/AiKeyDialog";
import { readChatCommand, type ChatMessage } from "@repo/common/chat";
import { stepsText } from "../../../Component/ai/solution";
import { ResultBar } from "../../../Component/ai/ResultBar";
import {
  NOTHING_SELECTED,
  taskLabel,
  useAiCommand,
} from "../../../Component/ai/useAiCommand";
import {
  type StuckCommand,
  ChatPanel,
} from "../../../Component/chat/ChatPanel";
import {
  OwnQuickMessage,
  QuickMessage,
  usePointer,
} from "../../../Component/chat/QuickMessage";
import { useChat, type UnsentMessage } from "../../../Component/chat/useChat";
import {
  useCanvasEvent,
  useViewport,
} from "../../../Component/canvas-ui/hooks";
import { MathPanel } from "../../../Component/canvas-ui/MathPanel";
import { ContextMenu } from "../../../Component/canvas-ui/menus";
import { ShortcutsDialog } from "../../../Component/canvas-ui/ShortcutsDialog";
import { StylePanel } from "../../../Component/canvas-ui/StylePanel";
import { PhoneToolbar, Toolbar } from "../../../Component/canvas-ui/Toolbar";
import { PhoneHeader, TopBar } from "../../../Component/canvas-ui/TopBar";
import { EmptyState } from "../../../Component/canvas-ui/EmptyState";
import { exampleCanvas } from "../../../Component/canvas-ui/exampleCanvas";
import { useCanvasTheme } from "../../../Component/canvas-ui/theme";
import { setTheme, useTheme } from "../../../Component/theme/theme";
import { useIsPhone } from "../../../Component/useIsPhone";
import { ViewControls } from "../../../Component/canvas-ui/ViewControls";
import { getUserId, useUser } from "../../../Component/auth/session";
import axios, { isSignedOutError } from "../../../Component/axios";
import { useConfirm } from "../../../Component/confirm/confirm";
import { useNotification } from "../../../Component/notification/notification";
import type { Room } from "../../../Component/rooms/api";
import { roomQuery, roomsQuery } from "../../../Component/rooms/queries";
import { JoinScreen } from "../../../Component/rooms/JoinScreen";
import { SharePanel } from "../../../Component/rooms/SharePanel";
import useSocket from "../../../Component/socket/useSocket";
import { Opening } from "@/Component/Loader";

/** What was asked about a solution before, for the AI to go on from. */
const earlierQuestions = (messages: ChatMessage[], solution: number) =>
  messages
    .flatMap(({ id, text, replyToId, reply }) => {
      if (reply || replyToId !== solution) return [];
      const answer = messages.find((message) => message.replyToId === id);
      return answer?.reply?.kind === "text"
        ? [{ question: text, answer: answer.reply.text }]
        : [];
    })
    .slice(-6);

/** The width of the chat with the space around it. */
const CHAT_WIDTH = 382;
/** From here on there is room for the chat beside everything else. */
const isWide = () => window.innerWidth >= 1160;

const PREFERENCES_KEY = "penparty:tools";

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
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = use(params);
  const router = useRouter();
  const socket = useSocket();
  const { addNotification } = useNotification();
  const confirm = useConfirm();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const client = useQueryClient();
  const [room, setRoom] = useState<Room | null>(null);
  /** From the dashboard, so the name is there before the canvas is. */
  const [knownName] = useState(
    () =>
      client
        .getQueryData(roomsQuery.queryKey)
        ?.find(({ id }) => id === Number(roomId))?.name,
  );
  /** Why this canvas cannot be shown. */
  const [failure, setFailure] = useState<
    "deleted" | "removed" | "no-access" | null
  >(null);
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
  const [mathOpen, setMathOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [draft, setDraft] = useState("");
  /** Whether Ask AI chose the command in the draft, instead of the person. */
  const [suggested, setSuggested] = useState(false);
  const [stuck, setStuck] = useState<StuckCommand | null>(null);
  /** The solution that the next message asks the AI about. */
  const [about, setAbout] = useState<ChatMessage | null>(null);
  const [chatFocus, setChatFocus] = useState(0);
  const [quick, setQuick] = useState<{ x: number; y: number } | null>(null);
  // Open while set. The reason is empty when the person asked for it.
  const [keyDialog, setKeyDialog] = useState<{ reason?: string } | null>(null);
  const openedByPlot = useRef(false);
  // Open unless hidden by hand.
  const [mapOpen, setMapOpen] = useState(true);
  /** The parts of the background that do not follow the theme. */
  const chosen = useRef<Partial<CanvasBackground>>({});
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  // The canvas reads these while drawing, without waiting for a render.
  const modeRef = useRef<DrawingMode>(mode);
  const styleRef = useRef(style);
  const settingsRef = useRef(settings);
  const socketRef = useRef(socket);
  const people = useCollaborators(userId);
  const readOnly = room?.role === "VIEWER";
  const phone = useIsPhone() ?? false;
  const viewport = useViewport();
  const user = useUser();
  const theme = useTheme();

  useCanvasEvent("tool-change", setMode);
  useCanvasEvent("selection", (next) => {
    setSelection(next);
    // Opened for a plot, so it goes away with it instead of starting a new one.
    if (!next.math && openedByPlot.current) {
      openedByPlot.current = false;
      setMathOpen(false);
    }
  });
  useCanvasEvent("plot-click", () => {
    if (mathOpen) return;
    openedByPlot.current = true;
    openMath();
  });
  useCanvasEvent("connection-status", setConnection);
  useCanvasEvent("context-menu", setMenu);
  useCanvasEvent("error", (message) => addNotification("error", message));
  useCanvasEvent("access-denied", ({ deleted }) => {
    setFailure(deleted ? "deleted" : "removed");
    void client.invalidateQueries(roomsQuery);
  });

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
  const chooseBackground = (
    choice: Partial<CanvasBackground>,
    dark = theme === "dark",
  ) => {
    const { color, ...rest } = choice;
    const themed = themeBackground(dark);
    // The theme's own color is not a choice, so that it can change with it.
    chosen.current = color && color !== themed.color ? choice : rest;
    updateSettings({ background: { ...themed, ...chosen.current } });
  };
  const changeTheme = (dark: boolean) => {
    setTheme(dark ? "dark" : "light");
    chooseBackground({ ...chosen.current, color: undefined }, dark);
  };
  const savePreferences = () => {
    try {
      localStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify({
          style: styleRef.current,
          settings: {
            ...settingsRef.current,
            background: chosen.current,
          },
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
      chosen.current = chosenBackground(saved.settings?.background);
      settingsRef.current = {
        ...settingsRef.current,
        ...saved.settings,
        background: { ...settingsRef.current.background, ...chosen.current },
      };
      setStyle(styleRef.current);
      setSettings(settingsRef.current);
    } catch {
      // Keep the defaults.
    }
  }, []);

  useEffect(() => {
    if (!theme) return;
    const background = {
      ...themeBackground(theme === "dark"),
      ...chosen.current,
    };
    settingsRef.current = { ...settingsRef.current, background };
    setSettings(settingsRef.current);
    controls?.refreshSettings();
  }, [theme, controls]);

  // Find the room, then open its canvas. Temporary problems are retried.
  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let current: CanvasControls | null = null;
    let attempt = 0;
    const open = async () => {
      try {
        const found = await client.fetchQuery(roomQuery(roomId));
        if (stopped) return;
        setRoom(found);
        const created = await initDraw(canvasRef.current!, {
          modeRef,
          styleRef,
          settingsRef,
          socket: socketRef.current,
          room: found,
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
        // 400 is an address that is no room at all, such as an old link.
        if (status === 400 || status === 403 || status === 404) {
          setFailure("no-access");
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
  }, [roomId, client, addNotification]);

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

  const chat = useChat(controls, room?.id, userId);
  const ai = useAiCommand(controls, room?.id, chat);
  const { task } = ai;
  const pointer = usePointer();
  const drawingAtRisk = task?.status === "running" || !!ai.preview;
  useEffect(() => {
    if (!drawingAtRisk) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drawingAtRisk]);

  // The chat covers the left of the canvas, so the drawing makes room for it.
  const inset = chatOpen && !phone ? CHAT_WIDTH + 14 : 0;
  useEffect(() => {
    controls?.setInset(inset, isWide());
  }, [controls, inset]);
  // On phones the chat covers the canvas, and with it what the AI just made.
  const resultReady = !!ai.preview;
  useEffect(() => {
    if (phone && resultReady) setChatOpen(false);
  }, [phone, resultReady]);

  const openChat = () => {
    setChatOpen(true);
    // Smaller screens have room for one panel on the left.
    if (!isWide()) setMathOpen(false);
  };
  const closeChat = () => {
    setChatOpen(false);
    setChatFocus(0);
    if (!phone) document.getElementById("chat-button")?.focus();
  };
  const openMath = () => {
    setMathOpen(true);
    if (!isWide()) setChatOpen(false);
  };
  /** Opens the chat with the AI commands, keeping what was being written. */
  const openCommands = (command = "") => {
    if (readOnly || !controls) return;
    openChat();
    setSuggested(false);
    setDraft((current) => {
      const text = current.replace(/^\/\S*\s*/, "");
      return command ? `/${command} ${text}` : text.trim() ? `/ ${text}` : "/";
    });
    setChatFocus((count) => count + 1);
  };
  /** Opens the chat with the selection and the likeliest command for it. */
  const askAi = () => {
    if (!controls) return;
    const selected = controls.getSelectedShapesInfo().map(({ shape }) => shape);
    if (!selected.length) return;
    setAbout(null);
    openCommands(suggestCommand(selected));
    setSuggested(true);
  };
  const toggleMath = () => {
    openedByPlot.current = false;
    // The preview can be dragged into place with the select tool.
    if (mathOpen) return setMathOpen(false);
    controls?.setMode("select");
    openMath();
  };

  /** The working is only added once: after that, the button leads to it. */
  const addedSteps = useRef(new Map<number, string>());
  const addSteps = (message: ChatMessage) => {
    if (!controls || message.reply?.kind !== "solution") return;
    const before = addedSteps.current.get(message.id);
    if (!before || !controls.showElements([before])) {
      const id = controls.addSteps(
        stepsText(message.reply.problems),
        message.elementIds,
      );
      if (id) addedSteps.current.set(message.id, id);
    }
    if (phone) closeChat();
  };

  /** For buttons, which have no field to say in what is wrong. */
  const submitOrTell = (...message: Parameters<typeof submitMessage>) => {
    const problem = submitMessage(...message);
    if (problem) addNotification("info", problem);
  };

  const commandOnItsWay = useRef(false);
  /** Sends a message, and runs it if it is a command. Returns a problem. */
  const submitMessage = (
    text: string,
    {
      instead,
      ...options
    }: Partial<Pick<UnsentMessage, "clientId" | "at" | "about">> & {
      /** The drawing that this is another attempt at. */
      instead?: string[];
    } = {},
  ) => {
    const command = readChatCommand(text);
    // The AI only answers commands and questions about a solution.
    const solution = command
      ? undefined
      : chat.messages.find(({ id }) => id === options.about)?.reply;
    if (!command && !options.about) {
      void chat.send(text, options);
      return null;
    }
    if (readOnly)
      return "You can only view this canvas, so AI commands are off.";
    if (commandOnItsWay.current)
      return "Your last command is still being sent.";
    if (!command && solution?.kind !== "solution")
      return "That answer is no longer in the chat.";
    const job = command
      ? ai.prepare(command.command, command.request, instead)
      : ai.prepareQuestion({
          question: text,
          problems: solution!.kind === "solution" ? solution!.problems : [],
          earlier: earlierQuestions(chat.messages, options.about!),
        });
    if (job === NOTHING_SELECTED && command && command.command !== "draw") {
      setStuck({ command: command.command, text });
      openChat();
      return null;
    }
    if (typeof job === "string") return job;
    if (command) setStuck(null);
    if (!command) setAbout(null);
    commandOnItsWay.current = true;
    void chat.send(text, options).then((message) => {
      commandOnItsWay.current = false;
      if (message) void ai.run(job, message.id);
    });
    return null;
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
      else if (event.key === "/" && !readOnly) {
        // Also keeps the browser from opening its own search.
        event.preventDefault();
        openCommands();
      } else if (event.key === "c" && !phone && controls) {
        event.preventDefault();
        setQuick(
          pointer.current ?? {
            x: window.innerWidth / 2,
            y: window.innerHeight / 2,
          },
        );
      } else if (readOnly || event.shiftKey) return;
      else if (event.key === "m") toggleMath();
      else if (event.key === "q")
        updateSettings({ keepTool: !settingsRef.current.keepTool });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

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
          : new Blob(
              [await controls.exportSvg(selectionOnly, background.color)],
              {
                type: "image/svg+xml",
              },
            );
      if (!blob) {
        addNotification("info", "There is nothing to export yet.");
        return;
      }
      download(blob, `${room?.name ?? "canvas"}.${format}`);
    } catch (error) {
      addNotification("error", apiErrorMessage(error, "The export failed."));
    }
  };

  const importSvg = (file: File) =>
    void controls?.insertFiles([
      file.type ? file : new File([file], file.name, { type: "image/svg+xml" }),
    ]);

  const light = isLight(settings.background.color);
  useCanvasTheme(light);
  const back = async () => {
    if (
      !drawingAtRisk ||
      (await confirm({
        title: "Leave without your AI drawing?",
        description: "It is not on the canvas yet, so it will be lost.",
        action: "Leave",
        danger: true,
      }))
    )
      router.push("/Dashboard");
  };
  const openExample = () => {
    if (!controls || !viewport) return;
    const { width, height, offsetX, offsetY, zoom } = viewport;
    const center = {
      x: (width / 2 - offsetX) / zoom,
      y: (height / 2 - offsetY) / zoom,
    };
    if (controls.insertGeneratedElements(exampleCanvas(center, phone)) && phone)
      controls.zoomToFit();
  };
  const menuActions = {
    readOnly,
    isOwner: room?.role === "OWNER",
    ready: !!controls,
    hasSelection: !!selection?.count,
    mapShown: mapOpen,
    onBack: () => void back(),
    onImport: importSvg,
    onExport: (format: "png" | "svg") => void exportAs(format),
    onClear: () => {
      if (controls?.clearCanvas())
        addNotification("success", "Canvas cleared. Undo brings it back.");
    },
    onBackground: () => setBackgroundOpen(true),
    onShortcuts: () => setShortcutsOpen(true),
    onFit: () => controls?.zoomToFit(),
    onToggleMap: () => setMapOpen((open) => !open),
  };
  const header = {
    title: room?.name ?? knownName ?? "",
    connected: connection.connection === "connected",
    pending: connection.pending,
    readOnly,
    ready: !!controls,
    people: [
      ...(user && userId ? [{ userId, name: user.name }] : []),
      ...people,
    ],
    dark: !light,
    onDark: changeTheme,
    shareOpen,
    onShare: () => setShareOpen((open) => !open),
  };
  const tools = {
    mode,
    readOnly,
    disabled: !controls,
    keepTool: settings.keepTool,
    mathOpen,
    onMode: (next: DrawingMode) => controls?.setMode(next),
    onKeepTool: (keepTool: boolean) => updateSettings({ keepTool }),
    onMath: toggleMath,
    onFiles: (files: File[]) => void controls?.insertFiles(files),
  };
  if (failure === "deleted")
    return (
      <JoinScreen
        title="This canvas was deleted"
        message="The owner deleted it for everyone."
        asksCode={false}
      />
    );
  if (failure)
    return (
      <JoinScreen
        title="You don't have access to this canvas"
        message={
          failure === "removed"
            ? "You are no longer a member of it."
            : "It may have been deleted. If not, ask someone in it for the code or an invite link."
        }
      />
    );

  return (
    <TooltipProvider delayDuration={450} skipDelayDuration={300}>
      <main
        style={
          {
            backgroundColor: settings.background.color,
            "--side": `${chatOpen && !phone ? CHAT_WIDTH : 0}px`,
          } as CSSProperties
        }
        className="fixed inset-0 overflow-hidden text-(--ink) select-none"
      >
        <canvas
          ref={canvasRef}
          aria-label="Drawing canvas"
          data-ready={!!controls || undefined}
          className="canvas-paper fixed inset-0 h-dvh w-screen touch-none"
        />
        <CollaboratorCursors people={people} />
        {!phone && <OwnQuickMessage userId={userId} pointer={pointer} />}
        <Leaving ms={200}>
          {!controls && (
            <Opening className="opening-wait pointer-events-none fixed inset-0">
              {`Opening ${room?.name ?? knownName ?? "your canvas"}…`}
            </Opening>
          )}
        </Leaving>
        {phone ? (
          <PhoneHeader {...header} onBack={() => void back()} />
        ) : (
          <TopBar {...header} menu={menuActions} />
        )}
        {!readOnly && controls && !shareOpen && !(phone && mathOpen) && (
          <StylePanel
            mode={mode}
            style={style}
            selection={selection}
            phone={phone}
            eraserSize={settings.eraserSize}
            light={light}
            onStyle={updateStyle}
            onEraserSize={(eraserSize) => updateSettings({ eraserSize })}
            onCommand={(command) => controls.runCanvasCommand(command)}
            onAskAi={askAi}
          />
        )}
        {phone ? (
          <PhoneToolbar {...tools} menu={menuActions} />
        ) : (
          <Toolbar {...tools} />
        )}
        <ViewControls
          controls={controls}
          readOnly={readOnly}
          phone={phone}
          viewport={viewport}
          mapOpen={mapOpen}
          chat={{
            open: chatOpen,
            unread: chat.unread,
            onToggle: () => (chatOpen ? closeChat() : openChat()),
          }}
        />
        <Leaving>
          {controls &&
            viewport &&
            !viewport.content &&
            !viewport.previewing &&
            !readOnly &&
            !mathOpen &&
            !resultReady &&
            !shareOpen && (
              <EmptyState
                phone={phone}
                canShare={!readOnly}
                onExample={openExample}
                onGenerate={() => openCommands("draw")}
              />
            )}
        </Leaving>

        {controls && room && (
          <>
            <Leaving>
              {shareOpen && (
                <SharePanel room={room} onClose={() => setShareOpen(false)} />
              )}
            </Leaving>
            <Leaving>
              {mathOpen && (
                <MathPanel
                  controls={controls}
                  selected={selection?.math ?? null}
                  drawSpeed={settings.drawSpeed}
                  onDrawSpeed={(drawSpeed) => updateSettings({ drawSpeed })}
                  onClose={() => setMathOpen(false)}
                />
              )}
            </Leaving>
            <Leaving ms={220}>
              {chatOpen && (
                <ChatPanel
                  chat={chat}
                  ai={ai}
                  userId={userId}
                  userName={user?.name ?? ""}
                  people={people}
                  phone={phone}
                  readOnly={readOnly}
                  draft={draft}
                  onDraft={(next) => {
                    setDraft(next);
                    if (!readChatCommand(next)) setSuggested(false);
                  }}
                  suggested={suggested}
                  focus={chatFocus}
                  onSubmit={(text, retry) =>
                    submitMessage(text, {
                      clientId: retry?.clientId,
                      about: retry ? retry.about : about?.id,
                    })
                  }
                  about={about}
                  onAbout={(message) => {
                    setAbout(message);
                    setChatFocus((count) => count + 1);
                  }}
                  onAddSteps={addSteps}
                  light={light}
                  stuck={stuck}
                  onSendStuck={(elementIds) => {
                    if (elementIds) controls.selectElements(elementIds);
                    submitOrTell(stuck!.text);
                  }}
                  onEditStuck={() => {
                    setDraft(stuck!.text.replace(/^(\/\w+)$/, "$1 "));
                    setStuck(null);
                    setChatFocus((count) => count + 1);
                  }}
                  onTryAgain={({ elementIds }, { text }) =>
                    submitOrTell(text, { instead: elementIds })
                  }
                  onChange={(elementIds) => {
                    if (!controls.selectElements(elementIds)) return;
                    controls.showElements(elementIds);
                    openCommands("improve");
                  }}
                  selection={selection}
                  onCapture={() =>
                    controls.captureImage(true, 256, settings.background.color)
                  }
                  onShowSelection={() => {
                    const bounds = controls.selectionBounds();
                    if (bounds) controls.showArea(bounds);
                    if (phone) closeChat();
                  }}
                  onSelect={
                    phone
                      ? () => {
                          controls.setMode("select");
                          closeChat();
                        }
                      : undefined
                  }
                  onShowPreview={() => {
                    if (ai.previewBounds) controls.showArea(ai.previewBounds);
                    if (phone) closeChat();
                  }}
                  isOnCanvas={controls.hasElements}
                  onShow={(elementIds) => {
                    if (!controls.showElements(elementIds))
                      addNotification(
                        "info",
                        "That drawing is no longer on the canvas.",
                      );
                    else if (phone) closeChat();
                  }}
                  onOwnKey={() => setKeyDialog({})}
                  onClose={closeChat}
                />
              )}
            </Leaving>
            <Leaving>
              {resultReady && ai.previewBounds && viewport && (
                <ResultBar
                  bounds={ai.previewBounds}
                  viewport={viewport}
                  inset={inset}
                  keepLabel={
                    ai.preview?.command === "solve" ? "Keep answer" : "Keep"
                  }
                  onKeep={ai.keep}
                  onRemove={ai.remove}
                />
              )}
            </Leaving>
            <Leaving>
              {!chatOpen && task && (
                <div className="pointer-events-none fixed top-[70px] left-1/2 z-30 -translate-x-1/2 md:top-3.5">
                  <StatusBar
                    busy={task.status === "running"}
                    onShow={openChat}
                    onDiscard={task.status === "failed" ? ai.stop : undefined}
                  >
                    {task.status === "running"
                      ? taskLabel(task)
                      : "The AI command failed"}
                  </StatusBar>
                </div>
              )}
            </Leaving>
            {quick && (
              <QuickMessage
                at={quick}
                onSubmit={(text) => {
                  const { zoom, offsetX, offsetY } = viewport!;
                  const { x, y } = pointer.current ?? quick;
                  return submitMessage(text, {
                    at: { x: (x - offsetX) / zoom, y: (y - offsetY) / zoom },
                  });
                }}
                onClose={() => setQuick(null)}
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
                onAskAi={askAi}
                onClose={() => setMenu(null)}
              />
            )}
          </>
        )}
        <Leaving>
          {backgroundOpen && (
            <BackgroundPanel
              background={settings.background}
              chosen={Object.keys(chosen.current).length > 0}
              onChange={(change) =>
                chooseBackground({ ...chosen.current, ...change })
              }
              onReset={() => chooseBackground({})}
              onClose={() => setBackgroundOpen(false)}
            />
          )}
        </Leaving>
        <Leaving>
          {keyDialog && (
            <AiKeyDialog
              reason={keyDialog.reason}
              onClose={() => setKeyDialog(null)}
            />
          )}
        </Leaving>
        <Leaving>
          {shortcutsOpen && (
            <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />
          )}
        </Leaving>
      </main>
    </TooltipProvider>
  );
}
