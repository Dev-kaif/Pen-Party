"use client";

import { Check, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { CanvasMenu, type MenuActions } from "./CanvasMenu";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import type { Collaborator } from "./Collaborators";
import { Scribble } from "@/Component/Loader";

type HeaderProps = {
  title: string;
  connected: boolean;
  pending: number;
  readOnly: boolean;
  ready: boolean;
  /** The reader first, then everyone else who is here. */
  people: Pick<Collaborator, "userId" | "name">[];
  /** Whether this canvas is dark. Its background can differ from the theme. */
  dark: boolean;
  onDark: (dark: boolean) => void;
  shareOpen: boolean;
  onShare: () => void;
};

function Status({
  connected,
  pending,
  ready,
  icon,
}: Pick<HeaderProps, "connected" | "pending" | "ready"> & { icon?: boolean }) {
  const text = !connected
    ? pending
      ? `Offline, ${pending} unsaved`
      : ready
        ? "Reconnecting…"
        : "Connecting…"
    : pending
      ? "Saving…"
      : "Saved";
  return (
    <span
      role="status"
      className={cn(
        "flex shrink-0 items-center gap-1 text-[13px]",
        connected || !ready
          ? "text-(--hint)"
          : "bg-(--mark) px-1 text-(--on-mark)",
      )}
    >
      {icon && connected && !pending && (
        <Check size={14} aria-hidden className="canvas-badge" />
      )}
      {pending > 0 && connected && <Scribble size={12} />}
      {text}
    </span>
  );
}

function ViewOnly() {
  return (
    <span className="shrink-0 border border-(--line) px-1.5 text-[11px] font-bold">
      View only
    </span>
  );
}

function People({ people }: Pick<HeaderProps, "people">) {
  const most = 4;
  if (!people.length) return null;
  const face =
    "-ml-2 flex size-[30px] shrink-0 items-center justify-center rounded-full border-2 border-(--paper) bg-(--ink) text-[13px] font-bold text-(--paper)";
  return (
    <ul aria-label="Here now" className="flex shrink-0 pl-2">
      {people.slice(0, most).map((person) => (
        <li
          key={person.userId}
          title={person.name}
          className={cn(face, "canvas-pop")}
        >
          {[...person.name][0]?.toUpperCase()}
        </li>
      ))}
      {people.length > most && (
        <li className={face}>+{people.length - most}</li>
      )}
    </ul>
  );
}

function Share({ ready, shareOpen, onShare }: HeaderProps) {
  return (
    <button
      type="button"
      disabled={!ready}
      aria-expanded={shareOpen}
      onClick={onShare}
      className="canvas-press h-10 w-[76px] shrink-0 bg-(--ink) text-sm font-bold text-(--paper) disabled:opacity-50"
    >
      Share
    </button>
  );
}

export function TopBar(props: HeaderProps & { menu: MenuActions }) {
  const { title, readOnly, people } = props;
  return (
    <header className="canvas-from-top pointer-events-none fixed inset-x-3.5 top-3.5 z-30 flex items-start justify-between gap-3 *:pointer-events-auto">
      <div className="canvas-panel flex h-[46px] min-w-0 items-center gap-1.5 pr-3.5 pl-1">
        <CanvasMenu {...props.menu} />
        <h1 className="max-w-[min(360px,30vw)] truncate text-[15px] font-bold tracking-[-0.02em]">
          {title}
        </h1>
        <Status {...props} icon />
        {readOnly && <ViewOnly />}
      </div>
      <div className="flex shrink-0 items-center gap-3.5 pt-0.5">
        <ThemeSwitch
          dark={props.dark}
          onChange={props.onDark}
          className="h-10 w-[72px]"
        />
        <People people={people} />
        {!readOnly && <Share {...props} />}
      </div>
    </header>
  );
}

export function PhoneHeader(props: HeaderProps & { onBack: () => void }) {
  const { title, readOnly, people } = props;
  return (
    <header className="canvas-from-top fixed inset-x-0 top-0 z-30 flex h-[61px] items-center gap-2 border-b-2 border-(--line) bg-(--paper) pr-2.5 pl-1.5 text-(--ink)">
      <button
        type="button"
        aria-label="Back to all canvases"
        onClick={props.onBack}
        className="canvas-press flex size-11 shrink-0 items-center justify-center"
      >
        <ChevronLeft />
      </button>
      <div className="min-w-0 flex-1 leading-tight">
        <h1 className="truncate text-[17px] font-bold tracking-[-0.03em]">
          {title}
        </h1>
        <div className="flex items-center gap-1.5">
          <Status {...props} />
          {readOnly && <ViewOnly />}
        </div>
      </div>
      <ThemeSwitch
        dark={props.dark}
        onChange={props.onDark}
        className="h-10 w-[74px] max-[359px]:w-16"
      />
      {people.length > 1 && (
        <span
          role="img"
          aria-label={`${people.length} people here`}
          title={people.map(({ name }) => name).join(", ")}
          className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-(--ink) text-[15px] font-bold text-(--paper)"
        >
          {people.length}
        </span>
      )}
      {!readOnly && <Share {...props} />}
    </header>
  );
}
