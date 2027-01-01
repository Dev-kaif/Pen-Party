"use client";

import { Logo } from "@/Component/Logo";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import { useState } from "react";
import { order } from "../landing/order";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CodeButton, EmptyDashboard, StartButton } from "./EmptyDashboard";
import { ActivityList, Faces, Preview } from "./parts";
import { useListMotion } from "./useListMotion";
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
import { Scribble } from "@/Component/Loader";

function JoinField({ board }: Pick<LayoutProps, "board">) {
  const [code, setCode] = useState("");
  return (
    <form
      className="flex h-13 shrink-0"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.trim()) void board.join(code);
      }}
    >
      <Input
        aria-label="Room code"
        autoComplete="off"
        spellCheck={false}
        placeholder="K7PM-4XQD"
        maxLength={20}
        value={code}
        onChange={(event) => setCode(event.target.value)}
        className="dash-hand h-13 w-47.5 px-3.5 text-2xl uppercase"
      />
      <Button
        type="submit"
        disabled={board.busy === "join"}
        className="-ml-0.5 h-[52px] w-[77px] px-0"
      >
        {board.busy === "join" ? (
          <Scribble size={18} label="Joining" />
        ) : (
          "Join"
        )}
      </Button>
    </form>
  );
}

export function DesktopDashboard({ board, onDialog }: LayoutProps) {
  const picked =
    board.shown.find(({ id }) => id === board.pickedId) ?? board.shown[0];
  const list = useListMotion(
    board.shown.map(({ id }) => id),
    // Typing in the search must not set the whole list in motion.
    { instant: !!board.search, slides: true },
  );
  const newCanvas = (
    <button
      type="button"
      onClick={() => onDialog({ kind: "create" })}
      className="dash-new dash-title flex h-[90px] w-full shrink-0 cursor-pointer items-center justify-between bg-(--ink) pr-11 pl-6 text-(--paper) min-[1200px]:pl-12"
    >
      New canvas
      <Plus aria-hidden className="size-11" />
    </button>
  );
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex min-h-[97px] flex-wrap items-center gap-x-4 gap-y-3 border-b-2 border-(--ink) py-4 pr-6 pl-6 min-[1200px]:pr-12 min-[1200px]:pl-12">
        <div className="min-[1200px]:w-[338px]">
          <Logo />
        </div>
        <Filters board={board} className="flex border-2 border-(--ink)" />
        <div className="ml-auto flex min-w-[540px] flex-1 items-center justify-end gap-3.5">
          <Search
            board={board}
            className="h-[52px] max-w-[230px] min-w-32 flex-1"
          />
          <JoinField board={board} />
          <ThemeSwitch className="h-[52px] w-[86px]" />
          <Account board={board} />
        </div>
      </header>

      {board.rooms?.length === 0 ? (
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {newCanvas}
          <EmptyDashboard className="flex-1 px-6 py-10">
            <div className="dash-rise mt-9 flex gap-3.5" style={order(9)}>
              <StartButton onDialog={onDialog} className="h-14 px-8" />
              <CodeButton onDialog={onDialog} className="h-14 px-8" />
            </div>
          </EmptyDashboard>
        </main>
      ) : (
        <main className="grid min-h-0 flex-1 grid-cols-[minmax(0,862fr)_minmax(340px,578fr)]">
          <div className="min-w-0 overflow-y-auto border-r-3 border-(--ink)">
            {newCanvas}
            <ListNote board={board} />
            <ul ref={list}>
              {board.shown.map((room) => (
                <li key={room.id} className="border-b-2 border-(--ink)">
                  <button
                    type="button"
                    aria-current={room.id === picked?.id}
                    onClick={() => board.pick(room.id)}
                    onDoubleClick={() => board.open(room.id)}
                    className="dash-row flex h-[87px] w-full cursor-pointer items-center gap-4 pr-9 pl-6 text-left min-[1200px]:pl-12"
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="dash-title truncate">{room.name}</span>
                      {board.isNamesake(room) && <SharedTag />}
                    </span>
                    <Faces members={room.members} />
                    <span className="w-[150px] shrink-0 text-right whitespace-nowrap text-[17px] max-[1000px]:hidden">
                      {status(room)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {picked && (
            <aside
              aria-label={picked.name}
              className="dash-fade flex min-h-0 flex-col overflow-y-auto"
            >
              <Preview
                room={picked}
                className="min-h-[220px] flex-1 border-b-3 border-(--ink)"
              />
              <div className="px-5 pt-7 min-[1000px]:px-8 pb-[30px]">
                <h2
                  key={`name ${picked.id}`}
                  className="dash-swap truncate pr-1 text-[31px] leading-9 font-bold tracking-[-0.05em]"
                >
                  {picked.name}
                </h2>
                <p
                  key={`people ${picked.id}`}
                  className="dash-swap truncate text-[17px] text-(--hint)"
                >
                  With {picked.members.map(({ name }) => name).join(", ")}
                </p>
                <div className="mt-6 mb-7 min-h-[124px]">
                  <ActivityList room={picked} limit={3} faces />
                </div>
                <Actions room={picked} board={board} onDialog={onDialog} />
              </div>
            </aside>
          )}
        </main>
      )}
    </div>
  );
}
