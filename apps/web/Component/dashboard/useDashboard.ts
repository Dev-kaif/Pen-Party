"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isSignedOutError } from "../axios";
import { getUserId, signOut, useUser } from "../auth/session";
import { apiErrorMessage } from "../canvas-ui/errors";
import { useConfirm } from "../confirm/confirm";
import { useNotification } from "../notification/notification";
import {
  createRoom,
  deleteRoom,
  joinRoom,
  removeMember,
  renameRoom,
  sameName,
  type RoomEntry,
} from "../rooms/api";
import { roomsQuery, update } from "../rooms/queries";

export const FILTERS = ["All", "Yours", "Shared"] as const;
type Filter = (typeof FILTERS)[number];

/** How often to look again at who is drawing. */
const REFRESH_MS = 30_000;

/** How long typing has to pause before the search looks. */
const SEARCH_WAIT_MS = 250;

/** Everything the dashboard does. The two layouts only show it. */
export function useDashboard() {
  const [filter, setFilter] = useState<Filter>("All");
  const [search, setSearch] = useState("");
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const router = useRouter();
  const user = useUser();
  const confirm = useConfirm();
  const { addNotification } = useNotification();

  const showError = useCallback(
    (error: unknown, fallback: string) => {
      if (!isSignedOutError(error))
        addNotification("error", apiErrorMessage(error, fallback));
    },
    [addNotification],
  );

  const client = useQueryClient();
  const {
    data: rooms,
    error,
    refetch,
  } = useQuery({ ...roomsQuery, refetchInterval: REFRESH_MS });
  // A failed refresh keeps what is on screen, and says nothing.
  const failed = !!error && !rooms;
  useEffect(() => {
    if (failed) showError(error, "Your canvases could not be loaded.");
  }, [failed, error, showError]);

  const saving = useRef(0);
  /** Shows a change at once, and takes it back if the server refuses. */
  const change = async (
    apply: (rooms: RoomEntry[]) => RoomEntry[],
    save: () => Promise<unknown>,
    fallback: string,
  ) => {
    saving.current += 1;
    const before = client.getQueryData(roomsQuery.queryKey);
    await update(client, roomsQuery, apply);
    try {
      await save();
      return true;
    } catch (error) {
      // Right away, as loading the list may fail as well.
      client.setQueryData(roomsQuery.queryKey, before);
      showError(error, fallback);
      return false;
    } finally {
      // The list as the server has it, with or without the change.
      saving.current -= 1;
      if (!saving.current) void client.invalidateQueries(roomsQuery);
    }
  };

  // Each result loads a preview and a history, so not one for every letter.
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(
      () => setQuery(search.trim().toLowerCase()),
      SEARCH_WAIT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [search]);
  const shown = (rooms ?? []).filter(
    (room) =>
      (filter === "All" || (room.role === "OWNER") === (filter === "Yours")) &&
      // Clearing the search shows everything at once.
      (!search || room.name.toLowerCase().includes(query)),
  );

  const owns = (name: string) =>
    !!rooms?.some((room) => room.role === "OWNER" && sameName(room.name, name));

  const open = (id: number) => router.push(`/canvas/${id}`);

  async function enter(
    kind: "create" | "join",
    action: () => Promise<{ id: number }>,
    fallback: string,
  ) {
    if (busy) return;
    setBusy(kind);
    try {
      const { id } = await action();
      // So that the canvas is in the list when they come back.
      void client.invalidateQueries(roomsQuery);
      open(id);
    } catch (error) {
      showError(error, fallback);
      setBusy(null);
    }
  }

  return {
    user,
    rooms,
    shown,
    failed,
    retry: refetch,
    filter,
    setFilter,
    search,
    setSearch,
    /** Whether the name is taken, for a new canvas or the one renamed. */
    isTaken: (name: string, renamed?: RoomEntry) =>
      !(renamed && sameName(renamed.name, name)) && owns(name),
    /** Joined, but easily mistaken for one of their own. */
    isNamesake: (room: RoomEntry) => room.role !== "OWNER" && owns(room.name),
    pickedId,
    pick: setPickedId,
    busy,
    open,
    create: (name: string) =>
      enter("create", () => createRoom(name), "The canvas was not created."),
    join: (code: string) =>
      enter("join", () => joinRoom(code), "Joining failed. Try again."),

    rename: (room: RoomEntry, name: string) =>
      change(
        (all) =>
          all.map((other) =>
            other.id === room.id ? { ...other, name } : other,
          ),
        () => renameRoom(room.id, name),
        "The canvas could not be renamed.",
      ),

    /** Owners delete the canvas for everyone. Others only leave it. */
    async remove(room: RoomEntry) {
      const isOwner = room.role === "OWNER";
      const agreed = await confirm(
        isOwner
          ? {
              title: `Delete "${room.name}"?`,
              description:
                "The canvas and everything drawn in it will be gone for everyone. This cannot be undone.",
              action: "Delete canvas",
              danger: true,
            }
          : {
              title: `Leave "${room.name}"?`,
              description: "You need the canvas code to come back.",
              action: "Leave canvas",
              danger: true,
            },
      );
      if (!agreed) return;
      const done = await change(
        (all) => all.filter(({ id }) => id !== room.id),
        () =>
          isOwner ? deleteRoom(room.id) : removeMember(room.id, getUserId()!),
        "That did not work. Try again.",
      );
      if (!done) return;
      client.removeQueries({ queryKey: ["room", room.id] });
      addNotification(
        "success",
        isOwner ? `Deleted "${room.name}".` : `You left "${room.name}".`,
      );
    },

    async logOut() {
      const agreed = await confirm({
        title: "Log out?",
        description: "Your canvases stay here for when you log in again.",
        action: "Log out",
      });
      if (!agreed) return;
      if (await signOut())
        addNotification("success", "You have been logged out.");
      else
        addNotification(
          "error",
          "You are still logged in, as the server could not be reached. Try again.",
        );
    },
  };
}

export type Dashboard = ReturnType<typeof useDashboard>;
