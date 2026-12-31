"use client";

import { useLeaving } from "../Leaving";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowDown, ArrowUp, EyeOff, X } from "lucide-react";
import {
  CHAT_MAX_LENGTH,
  readChatCommand,
  type ChatMessage,
} from "@repo/common/chat";
import { cn } from "@/lib/utils";
import { taskLabel, type AiCommand } from "../ai/useAiCommand";
import { IconButton } from "../canvas-ui/controls";
import { landingTheme } from "../landing/fonts";
import { AiAnswer, CanvasLink, problemsLine, sameProblem } from "./AiAnswer";
import { SelectionPreview, type SelectionProps } from "./SelectionPreview";
import { DrawingCard } from "./DrawingCard";
import { action, actions, link, waiting } from "./styles";
import type { Chat, UnsentMessage } from "./useChat";
import {
  Command,
  CommandList,
  OWN_KEY,
  chosenCommand,
  commandOptions,
  commandQuery,
  type CommandOption,
} from "./commands";

export type ChatPanelProps = SelectionProps & {
  chat: Chat;
  ai: AiCommand;
  userId: number | null;
  userName: string;
  /** The others who are here now. */
  people: Array<{ userId: number; name: string }>;
  phone: boolean;
  readOnly: boolean;
  draft: string;
  onDraft: (draft: string) => void;
  /** The command was chosen for the person, who may want the other one. */
  suggested: boolean;
  /** Goes up to put the cursor in the message, right after the "/" if any. */
  focus: number;
  /** Returns what is wrong, or null once the message is on its way. */
  onSubmit: (
    text: string,
    retry?: Pick<UnsentMessage, "clientId" | "about">,
  ) => string | null;
  /** The solution that the next message asks the AI about. */
  about: ChatMessage | null;
  onAbout: (message: ChatMessage | null) => void;
  onAddSteps: (message: ChatMessage) => void;
  stuck: StuckCommand | null;
  /** Sends it after all, for these elements or else for the selection. */
  onSendStuck: (elementIds?: string[]) => void;
  onEditStuck: () => void;
  onTryAgain: (message: ChatMessage, request: ChatMessage) => void;
  onChange: (elementIds: string[]) => void;
  /** Whether the canvas has a light background. */
  light: boolean;
  isOnCanvas: (elementIds: string[]) => boolean;
  onShow: (elementIds: string[]) => void;
  onShowPreview: () => void;
  onOwnKey: () => void;
  onClose: () => void;
};

/** The time as short as it can be; the full date is in the tooltip. */
function sentAt(iso: string) {
  const date = new Date(iso);
  const time = date
    .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    .replace(/\s*[ap]\.?m\.?$/i, "");
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
}

function Time({ iso, className }: { iso: string; className?: string }) {
  return (
    <time
      dateTime={iso}
      title={new Date(iso).toLocaleString()}
      className={className}
    >
      {sentAt(iso)}
    </time>
  );
}

/** Messages of one person shortly after each other read as one. */
const GROUP_MS = 5 * 60_000;
function together(a: ChatMessage | undefined, b: ChatMessage | undefined) {
  return (
    !!a &&
    !!b &&
    !a.reply &&
    !b.reply &&
    a.userId === b.userId &&
    Math.abs(Date.parse(b.createdAt) - Date.parse(a.createdAt)) < GROUP_MS
  );
}

const face =
  "flex size-7 shrink-0 items-center justify-center rounded-full bg-(--ink) text-xs font-bold text-(--paper)";
const initial = (name: string) => [...name][0]?.toUpperCase();

function Entry({
  name,
  own,
  createdAt,
  text,
  isCommand,
  faded,
  readAs,
  about,
  first = true,
  last = true,
  fresh,
  children,
}: {
  name: string;
  own: boolean;
  createdAt: string;
  text: string;
  isCommand: boolean;
  faded?: boolean;
  /** The problems the AI read, for /solve. */
  readAs?: string;
  /** What a question to the AI is about. */
  about?: string;
  /** Whether it starts or ends a group of messages by one person. */
  first?: boolean;
  last?: boolean;
  /** It came in while the chat was open. */
  fresh?: boolean;
  children?: ReactNode;
}) {
  const command = isCommand ? readChatCommand(text) : null;
  return (
    <li
      className={cn(
        "flex text-base leading-[1.4]",
        fresh && "canvas-rise",
        first ? "mt-3.5 first:mt-0" : "mt-1",
        own ? "justify-end pl-9" : "gap-2 pr-4",
      )}
    >
      {!own &&
        (last ? (
          <span aria-hidden className={cn(face, "self-end")}>
            {initial(name)}
          </span>
        ) : (
          <span aria-hidden className="w-7 shrink-0" />
        ))}
      <div
        className={cn(
          "flex min-w-0 flex-col",
          own ? "items-end" : "items-start",
        )}
      >
        {own ? (
          <span className="sr-only">
            You, <Time iso={createdAt} />
          </span>
        ) : (
          <p
            className={cn(
              "mb-1 max-w-full truncate text-sm text-(--hint)",
              !first && "sr-only",
            )}
          >
            {name} <Time iso={createdAt} />
          </p>
        )}
        {about && (
          <p className="mb-1 max-w-full truncate text-[13px] text-(--hint)">
            Asked the AI about {about}
          </p>
        )}
        <p
          title={own ? new Date(createdAt).toLocaleString() : undefined}
          className={cn(
            "max-w-full px-[13px] py-[9px] break-words whitespace-pre-wrap select-text",
            own ? "bg-(--ink) text-(--paper)" : "bg-(--ink)/8",
            faded && "opacity-60",
          )}
        >
          {command ? (
            <>
              <Command>{`/${command.command}`}</Command>{" "}
              {command.request || readAs}
            </>
          ) : (
            text
          )}
        </p>
        {command?.request &&
          readAs &&
          !sameProblem(command.request, readAs) && (
            <p className="mt-1 max-w-full text-sm break-words whitespace-pre-wrap text-(--hint) select-text">
              Read as {readAs}
            </p>
          )}
        {children}
      </div>
    </li>
  );
}

/** What goes on with the command, for the person who sent it. */
function TaskStatus({ ai, onOwnKey }: { ai: AiCommand; onOwnKey: () => void }) {
  const task = ai.task!;
  if (task.status === "running")
    return (
      <div className="flex min-h-11 items-center gap-3 text-(--hint)">
        <span aria-hidden className="chat-dots flex gap-[7px]">
          <span className="size-[7px] bg-(--mark) outline-(--frame) [[data-canvas=light]_&]:outline" />
          <span className="size-[7px] bg-(--mark) outline-(--frame) [[data-canvas=light]_&]:outline" />
          <span className="size-[7px] bg-(--mark) outline-(--frame) [[data-canvas=light]_&]:outline" />
        </span>
        <span role="status">{taskLabel(task)}</span>
        <button
          type="button"
          onClick={ai.stop}
          className="canvas-press ml-auto min-h-9 px-2.5 font-bold text-(--ink) max-md:min-h-11"
        >
          Stop
        </button>
      </div>
    );
  return (
    <div className={waiting}>
      <div className="px-3.5 py-3">
        <b className="block">That did not work</b>
        <p role="alert">{task.error}</p>
      </div>
      <div className={actions}>
        <button
          type="button"
          onClick={task.offerKey ? onOwnKey : ai.retry}
          className={action}
        >
          {task.offerKey ? "Use your own AI key" : "Try again"}
        </button>
        <button type="button" onClick={ai.stop} className={action}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

/** A command that needs a selection, held back until there is one. */
export type StuckCommand = { command: "improve" | "solve"; text: string };

function Stuck({
  stuck,
  name,
  selection,
  lastDrawing,
  onSendStuck,
  onEditStuck,
}: {
  stuck: StuckCommand;
  name: string;
  lastDrawing: string[] | null;
} & Pick<ChatPanelProps, "selection" | "onSendStuck" | "onEditStuck">) {
  const [createdAt] = useState(() => new Date().toISOString());
  const improving = stuck.command === "improve";
  const count = selection?.count ?? 0;
  const useLast = improving && !count && lastDrawing;
  return (
    <>
      <Entry
        own
        name={name}
        createdAt={createdAt}
        text={stuck.text}
        isCommand
      />
      <li className="mt-3.5">
        <div className={waiting}>
          <div role="status" className="px-3.5 py-3">
            <b className="block">
              {count
                ? `${count === 1 ? "1 item" : `${count} items`} selected`
                : "Nothing is selected"}
            </b>
            <p className="text-(--hint)">
              {count
                ? `${improving ? "Improve" : "Solve"} this, or select something else.`
                : `Pick what you want ${improving ? "improved" : "solved"}${useLast ? ", or use the last drawing" : ""}.`}
            </p>
          </div>
          <div className={actions}>
            {(count > 0 || useLast) && (
              <button
                type="button"
                className={action}
                onClick={() => onSendStuck(count ? undefined : lastDrawing!)}
              >
                {count
                  ? improving
                    ? "Improve this"
                    : "Solve this"
                  : "Use last drawing"}
              </button>
            )}
            <button type="button" className={action} onClick={onEditStuck}>
              Edit message
            </button>
          </div>
        </div>
      </li>
    </>
  );
}

const REASONS = {
  rate: "Not sent. You are writing too fast, so wait a few seconds.",
  forbidden: "Not sent. You can only view this canvas.",
  not_in_room: "Not sent.",
};

function Unsent({
  item,
  name,
  onRetry,
  onDiscard,
}: {
  item: UnsentMessage;
  name: string;
  /** Returns what is wrong, or null once the message is on its way. */
  onRetry: () => string | null;
  onDiscard: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Entry
      own
      name={name}
      createdAt={item.createdAt}
      text={item.text}
      isCommand
      faded
      fresh
    >
      {item.failed && (
        <p
          role="alert"
          className="mt-0.5 flex flex-wrap gap-x-3 text-(--danger)"
        >
          {problem ?? (item.reason ? REASONS[item.reason] : "Not sent.")}
          <button
            type="button"
            className={link}
            onClick={() => setProblem(onRetry())}
          >
            Try again
          </button>
          <button type="button" className={link} onClick={onDiscard}>
            Delete
          </button>
        </p>
      )}
    </Entry>
  );
}

/** The solution that a question and its answer belong to, if it is loaded. */
function rootOf(answer: ChatMessage, messages: ChatMessage[]) {
  const question = messages.find(({ id }) => id === answer.replyToId);
  return messages.find(({ id }) => id === question?.replyToId) ?? null;
}

function typingText(people: Chat["typing"]) {
  const [first, second, ...rest] = people;
  if (!first) return "";
  if (!second) return `${first.name} is typing…`;
  if (!rest.length) return `${first.name} and ${second.name} are typing…`;
  return `${people.length} people are typing…`;
}

function Messages(props: ChatPanelProps) {
  const { chat, ai, userId, userName, onSubmit, onOwnKey } = props;
  const { messages, unsent, state, hasMore, unread, markRead } = chat;
  const { stuck } = props;
  const list = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLUListElement>(null);
  const following = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const drawn = useRef({ first: 0, height: 0, unsent: 0, stuck });
  const lastId = messages.at(-1)?.id;
  // What was there when the chat opened does not have to come in.
  const [opened, setOpened] = useState<number | null>(null);
  if (opened === null && state !== "loading") setOpened(lastId ?? 0);
  const isFresh = ({ id }: ChatMessage) => opened !== null && id > opened;

  useLayoutEffect(() => {
    const node = list.current!;
    const first = messages[0]?.id ?? 0;
    const before = drawn.current;
    if (unsent.length > before.unsent || (stuck && stuck !== before.stuck))
      following.current = true;
    if (following.current) node.scrollTop = node.scrollHeight;
    // Older messages came in above: what was being read stays in place.
    else if (before.first && first < before.first)
      node.scrollTop += node.scrollHeight - before.height;
    drawn.current = {
      first,
      height: node.scrollHeight,
      unsent: unsent.length,
      stuck,
    };
  }, [messages, unsent, stuck]);

  // The room for messages changes with the text box and the command list.
  useEffect(() => {
    const node = list.current!;
    const observer = new ResizeObserver(() => {
      if (following.current) node.scrollTop = node.scrollHeight;
      drawn.current.height = node.scrollHeight;
    });
    observer.observe(node);
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new message has to be marked as read too.
  useEffect(() => {
    if (!atBottom) return;
    const read = () => {
      if (!document.hidden) markRead();
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [atBottom, messages.length, lastId, markRead]);

  const own = (message: ChatMessage) => message.userId === userId;
  const solutions = new Map(
    messages.flatMap((message) =>
      message.reply?.kind === "solution"
        ? [
            [message.id, problemsLine(message.reply.problems)],
            [message.replyToId, problemsLine(message.reply.problems)],
          ]
        : [],
    ) as Array<[number, string]>,
  );
  const lastDrawing = [...messages]
    .reverse()
    .find(
      ({ reply, elementIds }) =>
        reply?.kind === "drawing" &&
        elementIds.length > 0 &&
        props.isOnCanvas(elementIds),
    );
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={list}
        role="log"
        aria-label="Messages"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: lets the keyboard scroll the messages.
        tabIndex={0}
        onScroll={(event) => {
          const node = event.currentTarget;
          const bottom =
            node.scrollHeight - node.scrollTop - node.clientHeight < 40;
          following.current = bottom;
          setAtBottom(bottom);
          if (node.scrollTop < 120) void chat.loadOlder();
        }}
        className="flex-1 overflow-y-auto overscroll-contain px-3.5 pt-4 pb-1 [overflow-anchor:none] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-(--ink)"
      >
        {hasMore && (
          <p className="pb-4 text-center text-sm text-(--hint)">
            Loading older messages…
          </p>
        )}
        <ul ref={content} className="flex flex-col">
          {messages.map((message, index) =>
            message.reply ? (
              <li
                key={message.id}
                className={cn(
                  "mt-3.5 first:mt-0",
                  isFresh(message) && "canvas-rise",
                )}
              >
                <span className="sr-only">
                  AI, <Time iso={message.createdAt} />
                </span>
                {message.reply.kind === "drawing" ? (
                  <DrawingCard
                    {...props}
                    message={message}
                    reply={message.reply}
                    own={own(message)}
                    request={messages.find(
                      ({ id }) => id === message.replyToId,
                    )}
                  />
                ) : (
                  <AiAnswer
                    {...props}
                    message={message}
                    own={own(message)}
                    root={
                      message.reply.kind === "solution"
                        ? message
                        : rootOf(message, messages)
                    }
                  />
                )}
                {message.isPrivate && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-sm text-(--hint)">
                    <EyeOff size={14} aria-hidden />
                    {ai.preview?.messageId === message.id
                      ? "Only you see this until you keep it"
                      : "Only you see this"}
                  </p>
                )}
              </li>
            ) : (
              <Entry
                key={message.id}
                own={own(message)}
                // Your own came in already, before it was sent.
                fresh={isFresh(message) && !own(message)}
                first={!together(messages[index - 1], message)}
                last={!together(message, messages[index + 1])}
                name={message.name}
                createdAt={message.createdAt}
                text={message.text}
                isCommand={!!message.command}
                readAs={
                  message.command === "solve"
                    ? solutions.get(message.id)
                    : undefined
                }
                about={
                  message.replyToId
                    ? (solutions.get(message.replyToId) ?? "an answer")
                    : undefined
                }
              >
                <CanvasLink {...props} message={message} own={own(message)} />
              </Entry>
            ),
          )}
          {ai.task && (
            <li className="canvas-rise mt-3.5 first:mt-0">
              <span className="sr-only">AI</span>
              <TaskStatus ai={ai} onOwnKey={onOwnKey} />
            </li>
          )}
          {unsent.map((item) => (
            <Unsent
              key={item.clientId}
              item={item}
              name={userName}
              onRetry={() => onSubmit(item.text, item)}
              onDiscard={() => chat.discard(item.clientId)}
            />
          ))}
          {stuck && (
            <Stuck
              key={stuck.text}
              {...props}
              stuck={stuck}
              name={userName}
              lastDrawing={lastDrawing?.elementIds ?? null}
            />
          )}
        </ul>
        {!messages.length && !unsent.length && !stuck && (
          <div className="flex h-full flex-col items-center justify-center text-center text-(--hint)">
            {state === "loading" ? (
              "Loading messages…"
            ) : state === "failed" ? (
              <>
                Messages could not be loaded.
                <button
                  type="button"
                  className={cn(link, "text-(--ink)")}
                  onClick={chat.retryLoad}
                >
                  Try again
                </button>
              </>
            ) : (
              "No messages yet. Say hello to everyone on this canvas."
            )}
          </div>
        )}
      </div>
      {!atBottom && unread > 0 && (
        <button
          type="button"
          onClick={() => {
            const node = list.current!;
            node.scrollTop = node.scrollHeight;
          }}
          className="canvas-rise canvas-press absolute bottom-9 left-1/2 flex h-9 -translate-x-1/2 items-center gap-1.5 bg-(--mark) px-3 text-sm font-bold whitespace-nowrap text-(--on-mark) max-md:h-11"
        >
          {unread} new
          <ArrowDown size={15} aria-hidden />
        </button>
      )}
      <p
        aria-live="polite"
        className="h-6 shrink-0 truncate px-4 text-[13px] text-(--hint)"
      >
        {typingText(chat.typing)}
      </p>
    </div>
  );
}

const PLACEHOLDERS = {
  draw: "What to draw",
  improve: "Add a wish",
  solve: "Add a note",
};

function Composer({
  chat,
  readOnly,
  draft,
  onDraft,
  suggested,
  focus,
  onSubmit,
  about,
  onAbout,
  onOwnKey,
  onClose,
  ...selecting
}: ChatPanelProps) {
  const listId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const [problem, setProblem] = useState("");
  const [active, setActive] = useState(0);
  /** The draft for which Escape closed the list. */
  const [dismissed, setDismissed] = useState<string | null>(null);
  // A chosen command is shown as a tag, and the field holds the rest.
  const { command, rest } = readOnly
    ? { command: null, rest: draft }
    : chosenCommand(draft);
  // Also for one that is typed out, as Enter sends it right away.
  const looksAt = readOnly ? null : readChatCommand(draft)?.command;
  const query = commandQuery(draft);
  const listed = query !== null && !readOnly && dismissed !== draft;
  const options = listed ? commandOptions(query) : [];
  // With no command left, Enter must not open the key by surprise.
  const highlighted =
    options.length === 1 && active === 0
      ? -1
      : Math.min(active, options.length - 1);

  useEffect(() => {
    if (!focus) return;
    const node = field.current!;
    node.focus();
    setDismissed(null);
    setActive(0);
    const end = node.value.startsWith("/ ") ? 1 : node.value.length;
    node.setSelectionRange(end, end);
  }, [focus]);

  // As tall as its text, up to about five lines. The first line starts after
  // the command, and the others run below it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the text.
  useLayoutEffect(() => {
    const node = field.current!;
    const width = pill.current?.offsetWidth;
    node.style.textIndent = width ? `${width + 6}px` : "";
    node.style.height = "0";
    node.style.height = `${Math.min(node.scrollHeight, 140)}px`;
  }, [draft]);

  const change = (next: string) => {
    onDraft(next);
    setProblem("");
    setActive(0);
    setDismissed(null);
    chat.sendTyping(next.trim().length > 0);
  };
  /** What is typed in the field, as part of the whole message. */
  const type = (value: string) =>
    change(
      !command || readChatCommand(value) || (value === "/" && !rest)
        ? value
        : `/${command} ${value}`,
    );
  const choose = (option: CommandOption) => {
    if (option === OWN_KEY) {
      setDismissed(draft);
      onOwnKey();
      return;
    }
    change(`/${option} ${draft.replace(/^\/\S*\s*/, "")}`);
    field.current?.focus();
  };
  const submit = () => {
    if (!draft.trim()) return;
    const wrong = onSubmit(draft.trim());
    if (wrong) setProblem(wrong);
    else {
      onDraft("");
      setProblem("");
    }
  };
  const viewerNote =
    readOnly && draft.startsWith("/")
      ? "You can only view this canvas, so AI commands are off."
      : "";

  return (
    <>
      {listed && (
        <CommandList
          id={listId}
          options={options}
          active={highlighted}
          onActive={setActive}
          onChoose={choose}
        />
      )}
      <form
        className="shrink-0 border-t border-(--soft) p-2.5 max-md:pb-[max(0.625rem,env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
          field.current?.focus();
        }}
      >
        {(problem || viewerNote) && (
          <p role="alert" className="mb-2 text-sm text-(--danger)">
            {problem || viewerNote}
          </p>
        )}
        {about?.reply?.kind === "solution" && (
          <p className="mb-2 flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">
              <b>Asking about</b> {problemsLine(about.reply.problems)}
            </span>
            <button
              type="button"
              aria-label="Stop asking about this"
              onClick={() => onAbout(null)}
              className="flex size-7 shrink-0 cursor-pointer items-center justify-center max-md:size-11"
            >
              <X size={16} aria-hidden />
            </button>
          </p>
        )}
        <div className="border-2 border-(--soft) bg-(--paper) focus-within:border-(--ink)">
          {(looksAt === "solve" || looksAt === "improve") && (
            <SelectionPreview
              {...selecting}
              command={looksAt}
              onCommand={suggested ? choose : undefined}
            />
          )}
          <div className="flex items-end p-1.5">
            {!command && !readOnly && (
              <button
                type="button"
                aria-label="AI commands"
                title="AI commands"
                // Keeps the focus, and the keyboard of phones, in the message.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (listed) setDismissed(draft);
                  else {
                    const rest = draft.replace(/^\/\S*\s*/, "");
                    change(rest ? `/ ${rest}` : "/");
                  }
                  field.current?.focus();
                }}
                className="canvas-press flex size-9 shrink-0 items-center justify-center bg-(--mark) text-lg font-bold text-(--on-mark) max-md:size-11"
              >
                /
              </button>
            )}
            <div className="relative flex min-w-0 flex-1 overflow-hidden">
              {command && (
                <span
                  ref={pill}
                  className="absolute top-1 left-0 z-1 flex h-7 items-center bg-(--mark) pl-2 font-bold text-(--on-mark) max-md:top-2"
                >
                  /{command}
                  <button
                    type="button"
                    aria-label={`Remove /${command}`}
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => {
                      change(rest);
                      field.current?.focus();
                    }}
                    className="canvas-press flex h-7 w-7 items-center justify-center focus-visible:outline-(--on-mark)! focus-visible:-outline-offset-3! max-md:h-11 max-md:w-11"
                  >
                    <X size={15} strokeWidth={2.5} aria-hidden />
                  </button>
                </span>
              )}
              <textarea
                ref={field}
                rows={1}
                role="combobox"
                aria-label="Message"
                aria-expanded={listed}
                aria-controls={listed ? listId : undefined}
                aria-autocomplete="list"
                aria-activedescendant={
                  listed && highlighted >= 0
                    ? `${listId}-${options[highlighted]}`
                    : undefined
                }
                maxLength={CHAT_MAX_LENGTH - (draft.length - rest.length)}
                placeholder={
                  command
                    ? PLACEHOLDERS[command]
                    : about
                      ? "Ask the AI why"
                      : "Message your team"
                }
                value={rest}
                onChange={(event) => type(event.target.value)}
                onBlur={() => chat.sendTyping(false)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  const { selectionStart, selectionEnd } = event.currentTarget;
                  if (
                    command &&
                    event.key === "Backspace" &&
                    !selectionStart &&
                    !selectionEnd
                  ) {
                    event.preventDefault();
                    change(rest);
                    return;
                  }
                  const step =
                    event.key === "ArrowDown"
                      ? 1
                      : event.key === "ArrowUp"
                        ? -1
                        : 0;
                  if (listed && step) {
                    event.preventDefault();
                    setActive(
                      (highlighted + step + options.length) % options.length,
                    );
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    if (listed) setDismissed(draft);
                    else if (about) onAbout(null);
                    else onClose();
                  } else if (
                    (event.key === "Enter" && !event.shiftKey) ||
                    (event.key === "Tab" && listed && !event.shiftKey)
                  ) {
                    const option = options[highlighted];
                    // A command that is written out is sent, not chosen again.
                    if (option && `/${option}` !== draft.trim()) {
                      event.preventDefault();
                      choose(option);
                    } else if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }
                }}
                onScroll={(event) => {
                  // The command scrolls along with the line it is on.
                  if (pill.current)
                    pill.current.style.translate = `0 ${-event.currentTarget.scrollTop}px`;
                }}
                className={cn(
                  "min-w-0 flex-1 resize-none bg-transparent py-1.5 pr-2 text-base leading-6 text-(--ink) outline-none placeholder:text-(--hint) max-md:py-2.5",
                  command ? "pl-1" : "pl-3.5",
                )}
              />
            </div>
            <button
              type="submit"
              aria-label="Send"
              disabled={!draft.trim()}
              className="canvas-press flex size-9 shrink-0 items-center justify-center text-(--ink) disabled:cursor-default disabled:text-(--hint) max-md:size-11"
            >
              <ArrowUp size={20} />
            </button>
          </div>
        </div>
        {draft.length > CHAT_MAX_LENGTH - 100 && (
          <p className="mt-1 text-right text-xs text-(--hint)">
            {draft.length} of {CHAT_MAX_LENGTH}
          </p>
        )}
      </form>
    </>
  );
}

/** How much of the bottom of the page the keyboard of a phone covers. */
function useKeyboardHeight() {
  return useSyncExternalStore(
    (changed) => {
      const view = window.visualViewport;
      view?.addEventListener("resize", changed);
      view?.addEventListener("scroll", changed);
      return () => {
        view?.removeEventListener("resize", changed);
        view?.removeEventListener("scroll", changed);
      };
    },
    () => {
      const view = window.visualViewport;
      return view
        ? Math.max(
            0,
            Math.round(window.innerHeight - view.height - view.offsetTop),
          )
        : 0;
    },
    () => 0,
  );
}

/** Who else is here, small enough for the header. */
function Faces({ people }: Pick<ChatPanelProps, "people">) {
  const most = 4;
  const small = cn(face, "-ml-1 size-6 text-[11px] ring-2 ring-(--panel)");
  if (!people.length) return null;
  return (
    <ul aria-label="In this chat now" className="flex pl-1">
      {people.slice(0, most).map(({ userId, name }) => (
        <li key={userId} title={name} className={small}>
          {initial(name)}
        </li>
      ))}
      {people.length > most && (
        <li className={small}>+{people.length - most}</li>
      )}
    </ul>
  );
}

function PhoneSheet(props: ChatPanelProps) {
  const keyboard = useKeyboardHeight();
  const content = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root
      open={!useLeaving()}
      onOpenChange={(open) => !open && props.onClose()}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dash-shade fixed inset-0 z-50 bg-[#111110]/60" />
        <Dialog.Content
          ref={content}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // The keyboard only comes up by itself for a command.
            event.preventDefault();
            if (!props.focus) content.current?.focus();
          }}
          style={{
            bottom: keyboard,
            height: `min(calc(100dvh - ${keyboard + 24}px), max(70dvh, 420px))`,
          }}
          className={cn(
            landingTheme,
            "chat-sheet fixed inset-x-0 z-50 flex flex-col border-t-[3px] border-(--ink) bg-(--panel)! text-(--ink) outline-none",
          )}
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-(--soft) py-2.5 pr-2 pl-5">
            <Dialog.Title className="text-[28px] leading-none font-bold tracking-[-0.04em]">
              Chat
            </Dialog.Title>
            <Faces people={props.people} />
            <Dialog.Close
              aria-label="Close"
              className="ml-auto flex size-11 cursor-pointer items-center justify-center"
            >
              <X aria-hidden size={24} />
            </Dialog.Close>
          </header>
          <Messages {...props} />
          <Composer {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The conversation: beside the canvas, or a sheet over it on phones. */
export function ChatPanel(props: ChatPanelProps) {
  if (props.phone) return <PhoneSheet {...props} />;
  return (
    <section
      id="chat"
      aria-label="Chat"
      data-has-text
      style={{ "--from": "bottom left" } as CSSProperties}
      className="canvas-panel canvas-pop fixed bottom-[134px] left-3.5 z-30 flex h-[min(626px,calc(100dvh-202px))] w-[368px] max-w-[calc(100vw-1.75rem)] flex-col min-[1160px]:bottom-[72px] min-[1160px]:h-[min(626px,calc(100dvh-140px))]"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-(--soft) py-2.5 pr-3 pl-4">
        <h2 className="text-lg font-bold tracking-[-0.02em]">Chat</h2>
        <Faces people={props.people} />
        <IconButton
          label="Close chat"
          side="bottom"
          className="ml-auto size-9"
          onClick={props.onClose}
        >
          <X size={20} />
        </IconButton>
      </header>
      <Messages {...props} />
      <Composer {...props} />
    </section>
  );
}
