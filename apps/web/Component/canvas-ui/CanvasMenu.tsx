"use client";

import { useRef, useState } from "react";
import {
  ArrowLeft,
  FileCode2,
  FileUp,
  Grid3x3,
  Image as ImageIcon,
  Keyboard,
  Map as MapIcon,
  Maximize,
  Menu,
  Trash2,
} from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { MenuItem } from "./menus";

export type MenuActions = {
  readOnly: boolean;
  isOwner: boolean;
  ready: boolean;
  hasSelection: boolean;
  mapShown: boolean;
  onBack: () => void;
  onImport: (file: File) => void;
  onExport: (format: "png" | "svg") => void;
  onClear: () => void;
  onBackground: () => void;
  onShortcuts: () => void;
  onFit: () => void;
  onToggleMap: () => void;
};

/** Lets a menu open the file picker, which must outlive the menu. */
export function useSvgPicker(onImport: (file: File) => void) {
  const ref = useRef<HTMLInputElement>(null);
  return {
    open: () => ref.current?.click(),
    input: (
      <input
        ref={ref}
        type="file"
        accept=".svg,image/svg+xml"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) onImport(file);
        }}
      />
    ),
  };
}

const Divider = () => (
  <Dropdown.Separator className="mx-2 my-1 h-px bg-(--soft)" />
);

export function CanvasMenu(actions: MenuActions) {
  const { readOnly, isOwner, ready, hasSelection } = actions;
  const picker = useSvgPicker(actions.onImport);
  const [open, setOpen] = useState(false);
  const selection = hasSelection ? "selection as " : "";
  return (
    <>
      <Dropdown.Root modal={false} open={open} onOpenChange={setOpen}>
        <Dropdown.Trigger
          aria-label="Menu"
          className="canvas-press flex size-9 shrink-0 items-center justify-center hover:bg-(--ink)/10 data-[state=open]:bg-(--ink)/10"
        >
          <Menu size={18} />
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content
            align="start"
            sideOffset={12}
            alignOffset={-9}
            collisionPadding={8}
            style={
              {
                "--from": "var(--radix-dropdown-menu-content-transform-origin)",
              } as React.CSSProperties
            }
            className="canvas-panel canvas-pop z-[60] min-w-60 p-1"
          >
            <MenuItem icon={<ArrowLeft size={15} />} onSelect={actions.onBack}>
              Back to all canvases
            </MenuItem>
            <Divider />
            {!readOnly && (
              <MenuItem
                icon={<FileUp size={15} />}
                disabled={!ready}
                onSelect={picker.open}
              >
                Import SVG…
              </MenuItem>
            )}
            <MenuItem
              icon={<ImageIcon size={15} />}
              disabled={!ready}
              onSelect={() => actions.onExport("png")}
            >
              Export {selection}PNG
            </MenuItem>
            <MenuItem
              icon={<FileCode2 size={15} />}
              disabled={!ready}
              onSelect={() => actions.onExport("svg")}
            >
              Export {selection}SVG
            </MenuItem>
            <Divider />
            <MenuItem
              icon={<Grid3x3 size={15} />}
              onSelect={actions.onBackground}
            >
              Background…
            </MenuItem>
            <MenuItem
              icon={<Maximize size={15} />}
              hint="⇧1"
              disabled={!ready}
              onSelect={actions.onFit}
            >
              Fit drawing
            </MenuItem>
            <MenuItem
              icon={<MapIcon size={15} />}
              onSelect={actions.onToggleMap}
            >
              {actions.mapShown ? "Hide map" : "Show map"}
            </MenuItem>
            <MenuItem
              icon={<Keyboard size={15} />}
              hint="?"
              onSelect={actions.onShortcuts}
            >
              Keyboard shortcuts
            </MenuItem>
            {isOwner && (
              <>
                <Divider />
                <MenuItem
                  danger
                  icon={<Trash2 size={15} className="text-(--danger)" />}
                  disabled={!ready}
                  onSelect={actions.onClear}
                >
                  Clear canvas
                </MenuItem>
              </>
            )}
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
      {picker.input}
    </>
  );
}
