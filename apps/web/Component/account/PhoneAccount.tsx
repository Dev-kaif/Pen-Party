"use client";

import Link from "next/link";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { Logo } from "@/Component/Logo";
import { AccountMenu } from "../dashboard/shared";
import { Avatar } from "../dashboard/parts";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import { Joined, menuLink } from "./Joined";
import { Sections } from "./sections";
import type { LayoutProps } from "./useAccount";

/** From edge to edge, with saving in reach of a thumb once it is needed. */
export function PhoneAccount({ board }: LayoutProps) {
  const { user, nameChanged } = board;
  return (
    <>
      <header className="flex h-19 items-center gap-3 border-b-2 border-(--rule) pr-5 pl-2">
        <Link
          href={menuLink.href}
          aria-label={menuLink.label}
          className="canvas-press -mr-2 flex size-11 items-center justify-center"
        >
          <ArrowLeft aria-hidden />
        </Link>
        <Logo />
        <ThemeSwitch className="ml-auto h-11 w-20 max-[350px]:hidden" />
        <span className="max-[350px]:ml-auto">
          <AccountMenu user={user} link={menuLink} onLogOut={board.logOut} />
        </span>
      </header>
      <div className="account-hero flex items-center gap-4 border-b-3 px-5 py-6">
        <Avatar name={board.name} className="account-avatar size-17 text-3xl" />
        <div className="min-w-0">
          <h1 className="dash-hand truncate text-[34px] leading-[1.15]">
            {user?.name}
          </h1>
          <Joined
            board={board}
            className="mt-0.5 text-[15px] leading-5 wrap-anywhere"
          />
        </div>
      </div>
      <main className="flex flex-col gap-6 pt-6 pb-28">
        <Sections board={board} />
      </main>
      <div
        inert={!nameChanged}
        data-open={nameChanged || undefined}
        className="account-bar fixed inset-x-0 bottom-0 z-10 border-t-2 border-(--ink) bg-(--paper) p-3"
      >
        <button
          type="button"
          disabled={board.busy === "name"}
          onClick={() => void board.saveName()}
          className="canvas-press flex h-14 w-full items-center justify-center gap-2 bg-(--mark) text-[19px] font-bold text-(--on-mark)"
        >
          {board.busy === "name" && (
            <LoaderCircle aria-hidden className="size-5 animate-spin" />
          )}
          Save changes
        </button>
      </div>
    </>
  );
}
