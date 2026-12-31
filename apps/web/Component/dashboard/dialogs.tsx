"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPSlot } from "@/components/ui/input-otp";
import { apiErrorMessage } from "../canvas-ui/errors";
import {
  formatCode,
  getInvite,
  type Invite,
  type RoomEntry,
} from "../rooms/api";

/** Mounted only while open, so closing is all there is to report. */
function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Submit({ busy, label }: { busy?: boolean; label: string }) {
  return (
    <Button type="submit" size="lg" disabled={busy} className="mt-5">
      {busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}
      {label}
    </Button>
  );
}

/** Codes are shown as K7PM-4XQD, but the dash is not part of them. */
const clean = (text: string) => text.replace(/[^a-z0-9]/gi, "").toUpperCase();

/** Eight boxes, filled by one real text field lying over them. */
export function CodeSheet({
  busy,
  onJoin,
  onClose,
}: {
  busy: boolean;
  onJoin: (code: string) => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  return (
    <Sheet title="Got a code?" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && code) onJoin(code);
        }}
      >
        <div
          // A whole code replaces what is typed, even when the boxes are full.
          onPasteCapture={(event) => {
            const pasted = clean(event.clipboardData.getData("text"));
            if (pasted.length !== 8) return;
            event.preventDefault();
            event.stopPropagation();
            setCode(pasted);
          }}
        >
          <InputOTP
            autoFocus
            aria-label="Room code"
            inputMode="text"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={8}
            value={code}
            onChange={(next) => setCode(clean(next))}
            // A pasted code may carry a dash or spaces.
            pasteTransformer={clean}
          >
            <div className="grid w-full grid-cols-4 gap-2">
              {[..."K7PM4XQD"].map((example, i) => (
                <InputOTPSlot
                  key={i}
                  index={i}
                  placeholder={code ? undefined : example}
                />
              ))}
            </div>
          </InputOTP>
        </div>
        <Submit busy={busy} label="Join canvas" />
      </form>
    </Sheet>
  );
}

export function NameSheet({
  title,
  action,
  initial = "",
  busy,
  onSubmit,
  onClose,
}: {
  title: string;
  action: string;
  initial?: string;
  busy?: boolean;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <Sheet title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && name.trim()) onSubmit(name.trim());
        }}
      >
        <Input
          autoFocus
          aria-label="Canvas name"
          placeholder="Launch plan"
          autoComplete="off"
          maxLength={50}
          value={name}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setName(event.target.value)}
        />
        <Submit busy={busy} label={action} />
      </form>
    </Sheet>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [state, setState] = useState<"Copy" | "Copied" | "Select it">("Copy");
  const text = useRef<HTMLInputElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("Copied");
      setTimeout(() => setState("Copy"), 1800);
    } catch {
      // Some browsers block copying, so leave the text ready to copy by hand.
      text.current?.select();
      setState("Select it");
    }
  };
  return (
    <div>
      <p className="mb-2 font-bold">{label}</p>
      <div className="flex">
        <Input
          ref={text}
          readOnly
          aria-label={label}
          value={value}
          onFocus={(event) => event.target.select()}
        />
        <Button
          aria-label={`Copy ${label.toLowerCase()}`}
          onClick={copy}
          className="-ml-0.5 h-14 min-w-24 px-3"
        >
          {state}
        </Button>
      </div>
    </div>
  );
}

/** The code and link that let people in. People are managed on the canvas. */
export function ShareSheet({
  room,
  onClose,
}: {
  room: RoomEntry;
  onClose: () => void;
}) {
  const [invite, setInvite] = useState<Invite>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    getInvite(room.id).then(
      (next) => current && setInvite(next),
      (problem) =>
        current &&
        setError(apiErrorMessage(problem, "The invite could not be loaded.")),
    );
    return () => {
      current = false;
    };
  }, [room.id]);
  return (
    <Sheet title="Share canvas" onClose={onClose}>
      <p className="mb-5 truncate text-(--hint)">
        {room.name}
        {invite &&
          (invite.joinRole === "EDITOR"
            ? ". People who join can draw."
            : ". People who join can only look.")}
      </p>
      {error && <p role="alert">{error}</p>}
      {!invite && !error && <p className="text-(--hint)">Loading…</p>}
      {invite && (
        <div className="flex flex-col gap-4">
          <CopyRow label="Room code" value={formatCode(invite.code)} />
          <CopyRow
            label="Invite link"
            value={`${window.location.origin}/join/${invite.code}`}
          />
          {room.role === "OWNER" && (
            <p className="text-[15px] text-(--hint)">
              To change who can do what, open the canvas and press Share.
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
