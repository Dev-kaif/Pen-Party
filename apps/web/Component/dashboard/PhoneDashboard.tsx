"use client";

import { ThemeSwitch } from "../theme/ThemeSwitch";
import { Plus } from "lucide-react";
import { ActivityList, Faces, Preview } from "./parts";
import {
  Account,
  Actions,
  Filters,
  ListNote,
  Logo,
  Search,
  status,
  type LayoutProps,
} from "./shared";

export function PhoneDashboard({ board, onDialog }: LayoutProps) {
  // The first canvas starts open. Tapping an open one closes it.
  const openId = board.pickedId === null ? board.shown[0]?.id : board.pickedId;
  return (
    <div className="min-h-dvh pb-[72px]">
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

      <main>
        <ListNote board={board} />
        <ul>
          {board.shown.map((room) => {
            const open = room.id === openId;
            return (
              <li key={room.id} className="border-b-2 border-(--ink)">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-current={open}
                  onClick={() => board.pick(open ? 0 : room.id)}
                  className="dash-row flex min-h-[87px] w-full cursor-pointer items-center gap-3 px-5 py-2 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="dash-title block truncate">
                      {room.name}
                    </span>
                    <span className="mt-1 block text-[17px] leading-5">
                      {status(room)}
                    </span>
                  </span>
                  <Faces members={room.members} />
                </button>
                {open && (
                  <div className="px-5 pt-2.5 pb-5">
                    <Preview
                      room={room}
                      className="h-[200px] border-3 border-(--ink) p-3"
                    />
                    <div className="my-4">
                      <ActivityList room={room} ownId={board.ownId} limit={2} />
                    </div>
                    <Actions room={room} board={board} onDialog={onDialog} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 grid h-[72px] grid-cols-[219fr_171fr] border-t-2 border-(--ink) bg-(--paper) text-[19px] font-bold">
        <button
          type="button"
          onClick={() => onDialog({ kind: "create" })}
          className="flex cursor-pointer items-center justify-center gap-3 bg-(--ink) text-(--paper)"
        >
          <Plus aria-hidden />
          New canvas
        </button>
        <button
          type="button"
          onClick={() => onDialog({ kind: "code" })}
          className="cursor-pointer"
        >
          Enter code
        </button>
      </div>
    </div>
  );
}
