"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Check,
  FileCode2,
  FileUp,
  Image as ImageIcon,
  Keyboard,
  Link2,
  KeyRound,
  LoaderCircle,
  Menu,
  Palette,
  Sparkles,
  Trash2,
  WandSparkles,
  Calculator,
  Grid3x3,
} from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "./controls";
import { menuItemClass } from "./menus";
import type { Collaborator } from "./Collaborators";

function MenuContent({
  align,
  children,
}: {
  align: "start" | "end";
  children: ReactNode;
}) {
  return (
    <Dropdown.Portal>
      <Dropdown.Content
        align={align}
        sideOffset={8}
        collisionPadding={8}
        style={
          {
            "--from": "var(--radix-dropdown-menu-content-transform-origin)",
          } as React.CSSProperties
        }
        className="canvas-panel canvas-pop z-[60] min-w-56 rounded-xl p-1"
      >
        {children}
      </Dropdown.Content>
    </Dropdown.Portal>
  );
}

function Item({
  icon,
  children,
  hint,
  danger,
  ...props
}: Dropdown.DropdownMenuItemProps & {
  icon: ReactNode;
  hint?: string;
  danger?: boolean;
}) {
  return (
    <Dropdown.Item
      className={cn(menuItemClass, danger && "text-red-300")}
      {...props}
    >
      <span className="text-zinc-400">{icon}</span>
      <span className="flex-1">{children}</span>
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </Dropdown.Item>
  );
}

export function TopBar({
  title,
  connected,
  pending,
  readOnly,
  isOwner,
  ready,
  people,
  hasSelection,
  solving,
  stylePanelOpen,
  onBack,
  onImport,
  onExport,
  onClear,
  onBackground,
  onShortcuts,
  onGenerate,
  onImprove,
  onSolve,
  onOwnKey,
  onStylePanel,
}: {
  title: string;
  connected: boolean;
  pending: number;
  readOnly: boolean;
  isOwner: boolean;
  ready: boolean;
  people: Collaborator[];
  hasSelection: boolean;
  solving: boolean;
  stylePanelOpen: boolean;
  onBack: () => void;
  onImport: (file: File) => void;
  onExport: (format: "png" | "svg") => void;
  onClear: () => void;
  onBackground: () => void;
  onShortcuts: () => void;
  onGenerate: () => void;
  onImprove: () => void;
  onSolve: () => void;
  onOwnKey: () => void;
  onStylePanel: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const status = !connected
    ? pending
      ? `Offline, ${pending} unsaved`
      : "Reconnecting…"
    : pending
      ? "Saving…"
      : "Saved";
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this link", window.location.href);
    }
  };
  return (
    <header className="pointer-events-none fixed inset-x-4 top-4 z-30 flex items-start justify-between gap-2 *:pointer-events-auto">
      <div className="canvas-panel flex min-w-0 items-center rounded-xl p-1">
        <Dropdown.Root modal={false}>
          <Dropdown.Trigger
            aria-label="Menu"
            className="canvas-press flex size-8 shrink-0 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white data-[state=open]:bg-white/10"
          >
            <Menu size={17} />
          </Dropdown.Trigger>
          <MenuContent align="start">
            <Item icon={<ArrowLeft size={15} />} onSelect={onBack}>
              Back to all canvases
            </Item>
            <Dropdown.Separator className="mx-2 my-1 h-px bg-white/[0.07]" />
            {!readOnly && (
              <Item
                icon={<FileUp size={15} />}
                disabled={!ready}
                onSelect={() => fileInput.current?.click()}
              >
                Import SVG…
              </Item>
            )}
            <Item
              icon={<ImageIcon size={15} />}
              disabled={!ready}
              onSelect={() => onExport("png")}
            >
              Export {hasSelection ? "selection as " : ""}PNG
            </Item>
            <Item
              icon={<FileCode2 size={15} />}
              disabled={!ready}
              onSelect={() => onExport("svg")}
            >
              Export {hasSelection ? "selection as " : ""}SVG
            </Item>
            <Item icon={<Grid3x3 size={15} />} onSelect={onBackground}>
              Background…
            </Item>
            <Item icon={<Keyboard size={15} />} hint="?" onSelect={onShortcuts}>
              Keyboard shortcuts
            </Item>
            {isOwner && (
              <>
                <Dropdown.Separator className="mx-2 my-1 h-px bg-white/[0.07]" />
                <Item
                  danger
                  icon={<Trash2 size={15} className="text-red-300" />}
                  disabled={!ready}
                  onSelect={onClear}
                >
                  Clear canvas
                </Item>
              </>
            )}
          </MenuContent>
        </Dropdown.Root>
        <div className="flex min-w-0 items-center gap-2 px-2">
          <h1 className="max-w-24 truncate text-[13px] font-semibold text-zinc-100 sm:max-w-52">
            {title}
          </h1>
          <span
            role="status"
            className="flex shrink-0 items-center gap-1.5 text-xs text-zinc-400"
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                connected ? "bg-emerald-400" : "bg-amber-400",
              )}
            />
            <span className={connected ? "hidden sm:inline" : ""}>
              {status}
            </span>
          </span>
          {readOnly && (
            <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] text-zinc-300">
              View only
            </span>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".svg,image/svg+xml"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) onImport(file);
          }}
        />
      </div>

      <div className="canvas-panel flex shrink-0 items-center gap-1 rounded-xl p-1">
        {people.length > 0 && (
          <ul
            aria-label="Also here"
            className="hidden items-center -space-x-1.5 px-1.5 sm:flex"
          >
            {people.slice(0, 4).map((person) => (
              <li
                key={person.userId}
                title={person.name}
                style={{ backgroundColor: person.color }}
                className="flex size-6 items-center justify-center rounded-full text-[11px] font-semibold text-black ring-2 ring-[#17171f]"
              >
                {person.name.slice(0, 1).toUpperCase()}
              </li>
            ))}
            {people.length > 4 && (
              <li className="flex size-6 items-center justify-center rounded-full bg-zinc-700 text-[10px] font-semibold text-white ring-2 ring-[#17171f]">
                +{people.length - 4}
              </li>
            )}
          </ul>
        )}
        {!readOnly && (
          <IconButton
            label="Style"
            side="bottom"
            active={stylePanelOpen}
            className="size-8 md:hidden"
            onClick={onStylePanel}
          >
            <Palette size={16} />
          </IconButton>
        )}
        <Button className="max-sm:w-8 max-sm:px-0" onClick={share}>
          {copied ? <Check size={14} /> : <Link2 size={14} />}
          <span className="max-sm:sr-only">
            {copied ? "Link copied" : "Share"}
          </span>
        </Button>
        <Dropdown.Root modal={false}>
          <Dropdown.Trigger asChild>
            <Button tone="primary" disabled={!ready}>
              {solving ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Sparkles size={14} />
              )}
              {solving ? "Solving…" : "AI"}
            </Button>
          </Dropdown.Trigger>
          <MenuContent align="end">
            {!readOnly && (
              <>
                <Item icon={<Sparkles size={15} />} onSelect={onGenerate}>
                  Generate a drawing…
                </Item>
                <Item
                  icon={<WandSparkles size={15} />}
                  disabled={!hasSelection}
                  onSelect={onImprove}
                >
                  Improve selection…
                </Item>
              </>
            )}
            <Item
              icon={<Calculator size={15} />}
              disabled={solving}
              onSelect={onSolve}
            >
              Solve {hasSelection ? "selection" : "canvas"}
            </Item>
            <Item icon={<KeyRound size={15} />} onSelect={onOwnKey}>
              Your own AI key…
            </Item>
          </MenuContent>
        </Dropdown.Root>
      </div>
    </header>
  );
}
