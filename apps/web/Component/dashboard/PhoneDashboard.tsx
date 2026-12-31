"use client";

import { Logo } from "@/Component/Logo";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import { useState } from "react";
import { Plus } from "lucide-react";
import { order } from "../landing/order";
import { Fold } from "../Fold";
import { holdInView } from "../holdInView";
import type { RoomEntry } from "../rooms/api";
import { CodeButton, EmptyDashboard, StartButton } from "./EmptyDashboard";
import { ActivityList, Faces, Preview } from "./parts";
import {
  Account,
  Actions,
  Filters,
  ListNote,
  Search,
  SharedTag,
  status,
  type LayoutProps,
} from "./shared";
import { useListMotion } from "./useListMotion";

/** Loaded once it is first opened, and kept so that it can close smoothly. */
function Details({
  open,
  room,
  ...actions
}: LayoutProps & { open: boolean; room: RoomEntry }) {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return (
    <Fold open={open}>
      {opened && (
        <div className="px-5 pt-2.5 pb-5">
          <Preview
            room={room}
            className="h-[200px] border-3 border-(--ink) p-3"
          />
          <div className="my-4 min-h-14">
            <ActivityList room={room} limit={2} />
          </div>
          <Actions room={room} {...actions} />
        </div>
      )}
    </Fold>
  );
}

export function PhoneDashboard({ board, onDialog }: LayoutProps) {
  // The first canvas starts open. Tapping an open one closes it.
  const openId = board.pickedId === null ? board.shown[0]?.id : board.pickedId;
  const list = useListMotion(
    board.shown.map(({ id }) => id),
    { instant: !!board.search, slides: false },
  );
  // The empty page has the same two buttons, so the bar below would repeat them.
  const empty = board.rooms?.length === 0;
  return (
    <div className={empty ? "flex min-h-dvh flex-col" : "min-h-dvh pb-[72px]"}>
      <header>
        <div className="flex items-center justify-between px-5 pt-4">
          <Logo />
          <div className="flex items-center gap-3">
            <ThemeSwitch className="h-11 w-20" />
            <Account board={board} />
          </div>
        </div>
        <div className="px-5 pt-3.5 pb-3.5">
          <Search board={board} className="h-[52px] w-full" />
        </div>
        <Filters
          board={board}
          className="grid grid-cols-3 border-y-2 border-(--ink)"
        />
      </header>

      {empty ? (
        <main className="flex flex-1 flex-col px-5 pb-5">
          <EmptyDashboard className="flex-1 py-[clamp(14px,4dvh,32px)]" />
          <div className="dash-rise flex flex-col gap-3" style={order(9)}>
            <StartButton onDialog={onDialog} className="h-15 w-full" />
            <CodeButton onDialog={onDialog} className="h-15 w-full" />
          </div>
        </main>
      ) : (
        <>
          <main>
            <ListNote board={board} />
            <ul ref={list}>
              {board.shown.map((room) => {
                const open = room.id === openId;
                return (
                  <li key={room.id} className="border-b-2 border-(--ink)">
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-current={open}
                      onClick={(event) => {
                        board.pick(open ? 0 : room.id);
                        if (!open) holdInView(event.currentTarget);
                      }}
                      className="dash-row flex min-h-[87px] w-full cursor-pointer items-center gap-3 px-5 py-2 text-left"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2.5">
                          <span className="dash-title truncate">
                            {room.name}
                          </span>
                          {board.isNamesake(room) && <SharedTag />}
                        </span>
                        <span className="mt-1 block text-[17px] leading-5">
                          {status(room)}
                        </span>
                      </span>
                      <Faces members={room.members} />
                    </button>
                    <Details
                      open={open}
                      room={room}
                      board={board}
                      onDialog={onDialog}
                    />
                  </li>
                );
              })}
            </ul>
          </main>

          <div className="fixed inset-x-0 bottom-0 z-10 grid h-[72px] grid-cols-[219fr_171fr] border-t-2 border-(--ink) bg-(--paper) text-[19px] font-bold">
            <button
              type="button"
              onClick={() => onDialog({ kind: "create" })}
              className="dash-new flex cursor-pointer items-center justify-center gap-3 bg-(--ink) text-(--paper)"
            >
              <Plus aria-hidden />
              New canvas
            </button>
            <button
              type="button"
              onClick={() => onDialog({ kind: "code" })}
              className="dash-code cursor-pointer"
            >
              Enter code
            </button>
          </div>
        </>
      )}
    </div>
  );
}
