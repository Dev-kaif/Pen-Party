"use client";

import { DesktopAccount } from "@/Component/account/DesktopAccount";
import { PhoneAccount } from "@/Component/account/PhoneAccount";
import { useAccount } from "@/Component/account/useAccount";
import { landingTheme } from "@/Component/landing/fonts";
import { useIsPhone } from "@/Component/useIsPhone";

export default function AccountPage() {
  const board = useAccount();
  const phone = useIsPhone();
  const Layout = phone ? PhoneAccount : DesktopAccount;
  return (
    <div className={`${landingTheme} dash-page min-h-dvh`}>
      {phone !== null && <Layout board={board} />}
    </div>
  );
}
