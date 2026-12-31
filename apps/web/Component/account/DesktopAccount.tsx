"use client";

import Link from "next/link";
import { Logo } from "@/Component/Logo";
import { Drawing } from "../landing/Drawing";
import { AccountMenu } from "../dashboard/shared";
import { Avatar } from "../dashboard/parts";
import { ThemeSwitch } from "../theme/ThemeSwitch";
import { SmallButton } from "./parts";
import { Joined, menuLink } from "./Joined";
import { Sections } from "./sections";
import type { LayoutProps } from "./useAccount";

export function DesktopAccount({ board }: LayoutProps) {
  const { user } = board;
  return (
    <>
      <header className="flex h-[93px] items-center gap-3.5 border-b-2 border-(--rule) px-6 min-[1200px]:px-12">
        <Logo />
        <Link
          href={menuLink.href}
          className="account-link ml-auto px-1 text-[17px] font-bold"
        >
          {menuLink.label}
        </Link>
        <ThemeSwitch className="ml-3 h-[52px] w-[86px]" />
        <AccountMenu user={user} link={menuLink} onLogOut={board.logOut} />
      </header>
      <div className="account-hero flex min-h-[187px] items-center gap-8 border-b-3 px-6 min-[1200px]:px-12">
        <Avatar
          name={board.name}
          className="account-avatar size-24 text-[44px]"
        />
        <div className="min-w-0 flex-1">
          <h1 className="dash-hand truncate text-[44px] leading-[1.15]">
            {user?.name}
          </h1>
          <Joined board={board} className="mt-1.5 truncate text-[15px]" />
        </div>
        <SmallButton
          busy={board.busy === "name"}
          disabled={!board.nameChanged || board.busy === "name"}
          onClick={() => void board.saveName()}
          className="account-save dash-hand h-[50px]! px-7 text-[19px]!"
        >
          Save changes
        </SmallButton>
      </div>
      <div aria-hidden>
        <Drawing
          viewBox="0 0 204 16"
          label=""
          className="mx-auto mt-7 h-4 w-51 text-(--faint) [stroke-width:2.5]"
        >
          <path
            pathLength={1}
            d="M2 8C22 2 34 10 50 9C66 8 66 2 84 2C104 2 108 13 128 13C148 13 150 3 170 2C184 1 192 3 202 6"
          />
        </Drawing>
      </div>
      <main className="mx-auto flex max-w-[712px] flex-col gap-8 px-6 pt-8 pb-24">
        <Sections board={board} />
      </main>
    </>
  );
}
