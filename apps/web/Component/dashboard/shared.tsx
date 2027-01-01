"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RoomEntry } from "../rooms/api";
import { dayName } from "./format";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Avatar } from "./parts";
import { FILTERS, type Dashboard } from "./useDashboard";

/** What a layout asks the page to open. */
export type Dialog =
  | { kind: "create" }
  | { kind: "code" }
  | { kind: "rename"; room: RoomEntry }
  | { kind: "share"; room: RoomEntry };

export type LayoutProps = {
  board: Dashboard;
  onDialog: (dialog: Dialog) => void;
};

/** On a joined canvas that has the name of one of their own. */
export function SharedTag() {
  return (
    <span className="shrink-0 bg-(--mark) px-2 text-[15px] leading-6 font-bold text-(--on-mark) [[aria-current=true]_&]:bg-(--on-mark) [[aria-current=true]_&]:text-(--mark)">
      Shared
    </span>
  );
}

/** The person's own menu. It links to where they are not. */
export function AccountMenu({
  user,
  link,
  onLogOut,
}: {
  user: { name: string; email: string } | null | undefined;
  link: { href: string; label: string };
  onLogOut: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Your account"
        className="canvas-press shrink-0 rounded-full"
      >
        <Avatar name={user?.name ?? ""} className="size-11 text-lg" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel className="max-w-64 px-3 py-2">
          <p className="truncate font-bold">{user?.name}</p>
          <p className="truncate text-sm text-(--hint)">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href={link.href}>{link.label}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onLogOut}>Log out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Account({ board }: { board: Dashboard }) {
  return (
    <AccountMenu
      user={board.user}
      link={{ href: "/account", label: "Your profile" }}
      onLogOut={() => void board.logOut()}
    />
  );
}

export function Filters({
  board,
  className,
}: {
  board: Dashboard;
  className: string;
}) {
  return (
    <ToggleGroup
      type="single"
      aria-label="Which canvases"
      value={board.filter}
      // Pressing the chosen one again must not leave nothing chosen.
      onValueChange={(next) => {
        const filter = FILTERS.find((value) => value === next);
        if (filter) board.setFilter(filter);
      }}
      className={className}
    >
      {FILTERS.map((filter) => (
        <ToggleGroupItem key={filter} value={filter}>
          {filter}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function Search({
  board,
  className,
}: {
  board: Dashboard;
  className?: string;
}) {
  return (
    <Input
      type="search"
      aria-label="Search canvases"
      placeholder="Search canvases"
      value={board.search}
      onChange={(event) => board.setSearch(event.target.value)}
      className={cn("h-[52px]", className)}
    />
  );
}

export const status = (room: RoomEntry) =>
  room.drawing ? (
    <span className="font-bold">{room.drawing} drawing now</span>
  ) : (
    <span>Edited {dayName(room.editedAt)}</span>
  );

/** Jump in, share and the rest of what can be done with a canvas. */
export function Actions({
  room,
  board,
  onDialog,
}: LayoutProps & { room: RoomEntry }) {
  const isOwner = room.role === "OWNER";
  return (
    <div className="flex gap-2.5">
      <Button
        onClick={() => board.open(room.id)}
        className="min-w-0 flex-1 px-2"
      >
        Jump in
      </Button>
      {room.role !== "VIEWER" && (
        <Button
          variant="outline"
          onClick={() => onDialog({ kind: "share", room })}
          className="min-[1200px]:px-11"
        >
          Share
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            aria-label={`More for ${room.name}`}
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {isOwner && (
            <DropdownMenuItem
              onSelect={() => onDialog({ kind: "rename", room })}
            >
              Rename
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => void board.remove(room)}>
            {isOwner ? "Delete" : "Leave"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Shown in place of the list when it has nothing in it. */
export function ListNote({ board }: { board: Dashboard }) {
  if (!board.rooms && !board.failed)
    return (
      <div
        role="status"
        aria-label="Loading your canvases"
        className="flex flex-col gap-4 p-5"
      >
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex h-14 items-center gap-4">
            <Skeleton className="size-11 shrink-0" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className={cn("h-4", ["w-3/5", "w-2/5", "w-1/2"][i])} />
              <Skeleton className="h-3 w-1/4" />
            </div>
          </div>
        ))}
      </div>
    );
  const note = board.rooms && !board.shown.length && "No canvas matches.";
  if (board.failed && !board.rooms)
    return (
      <div className="px-5 py-10 md:px-12">
        <p>Your canvases could not be loaded.</p>
        <button
          type="button"
          onClick={() => void board.retry()}
          className="mt-3 cursor-pointer font-bold underline underline-offset-4"
        >
          Try again
        </button>
      </div>
    );
  return note && <p className="px-5 py-10 text-(--hint) md:px-12">{note}</p>;
}
