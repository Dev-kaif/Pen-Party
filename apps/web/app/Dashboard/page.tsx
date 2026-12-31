"use client";

import { useState, useSyncExternalStore } from "react";
import {
  CodeSheet,
  NameSheet,
  ShareSheet,
} from "@/Component/dashboard/dialogs";
import { DesktopDashboard } from "@/Component/dashboard/DesktopDashboard";
import { PhoneDashboard } from "@/Component/dashboard/PhoneDashboard";
import type { Dialog } from "@/Component/dashboard/shared";
import { useDashboard } from "@/Component/dashboard/useDashboard";
import { landingTheme } from "@/Component/landing/fonts";

const PHONE = "(max-width: 767px)";

function watchWidth(changed: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

/** Phones and larger screens get their own layout, never a mix of the two. */
function useIsPhone() {
  return useSyncExternalStore(
    watchWidth,
    () => window.matchMedia(PHONE).matches,
    () => null,
  );
}

export default function DashboardPage() {
  const board = useDashboard();
  const phone = useIsPhone();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const Layout = phone ? PhoneDashboard : DesktopDashboard;

  return (
    <div className={`${landingTheme} dash-page min-h-dvh`}>
      <h1 className="sr-only">Your canvases</h1>
      {phone !== null && <Layout board={board} onDialog={setDialog} />}

      {dialog?.kind === "create" && (
        <NameSheet
          title="New canvas"
          action="Create canvas"
          busy={board.busy === "create"}
          onSubmit={(name) => void board.create(name)}
          onClose={close}
        />
      )}
      {dialog?.kind === "rename" && (
        <NameSheet
          title="Rename canvas"
          action="Save name"
          initial={dialog.room.name}
          onSubmit={(name) => {
            close();
            void board.rename(dialog.room, name);
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === "code" && (
        <CodeSheet
          busy={board.busy === "join"}
          onJoin={(code) => void board.join(code)}
          onClose={close}
        />
      )}
      {dialog?.kind === "share" && (
        <ShareSheet room={dialog.room} onClose={close} />
      )}
    </div>
  );
}
