"use client";

import { useState } from "react";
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
import { useIsPhone } from "@/Component/useIsPhone";

export default function DashboardPage() {
  const board = useDashboard();
  const phone = useIsPhone();
  // Kept after closing, so that it can still be seen leaving.
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const show = (next: Dialog) => {
    setDialog(next);
    setOpen(true);
    setCount(count + 1);
  };
  const close = () => setOpen(false);
  const sheet = { open, onClose: close };
  const Layout = phone ? PhoneDashboard : DesktopDashboard;

  return (
    <div className={`${landingTheme} dash-page min-h-dvh`}>
      <h1 className="sr-only">Your canvases</h1>
      {phone !== null && <Layout board={board} onDialog={show} />}

      {dialog?.kind === "create" && (
        <NameSheet
          key={count}
          {...sheet}
          title="New canvas"
          action="Create canvas"
          busy={board.busy === "create"}
          isTaken={board.isTaken}
          onSubmit={(name) => void board.create(name)}
        />
      )}
      {dialog?.kind === "rename" && (
        <NameSheet
          key={count}
          {...sheet}
          title="Rename canvas"
          action="Save name"
          initial={dialog.room.name}
          isTaken={(name) => board.isTaken(name, dialog.room)}
          onSubmit={(name) => {
            close();
            void board.rename(dialog.room, name);
          }}
        />
      )}
      {dialog?.kind === "code" && (
        <CodeSheet
          key={count}
          {...sheet}
          busy={board.busy === "join"}
          onJoin={(code) => void board.join(code)}
        />
      )}
      {dialog?.kind === "share" && (
        <ShareSheet key={count} {...sheet} room={dialog.room} />
      )}
    </div>
  );
}
