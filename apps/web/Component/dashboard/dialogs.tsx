"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPSlot } from "@/components/ui/input-otp";
import { apiErrorMessage } from "../canvas-ui/errors";
import { JOIN_ROLES, type JoinRole, type RoomEntry } from "../rooms/api";
import { inviteQuery } from "../rooms/queries";
import { isRefusal } from "../QueryProvider";
import { Scribble } from "@/Component/Loader";
import { useSettlingText } from "@/Component/rooms/CodeBoxes";

export type SheetProps = { open: boolean; onClose: () => void };

export function Sheet({
  open,
  title,
  onClose,
  children,
}: SheetProps & { title: string; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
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
      {busy && <Scribble size={18} />}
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
  ...sheet
}: SheetProps & {
  busy: boolean;
  onJoin: (code: string) => void;
}) {
  const [code, setCode] = useState("");
  return (
    <Sheet title="Got a code?" {...sheet}>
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
  isTaken,
  onSubmit,
  ...sheet
}: SheetProps & {
  title: string;
  action: string;
  initial?: string;
  busy?: boolean;
  isTaken: (name: string) => boolean;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState("");
  const errorId = useId();
  return (
    <Sheet title={title} {...sheet}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (busy || !next) return;
          if (isTaken(next))
            setError(`You already have a canvas called "${next}".`);
          else onSubmit(next);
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
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setError("");
          }}
        />
        {error && (
          <p
            id={errorId}
            role="alert"
            className="dash-swap mt-2 break-words text-(--danger)"
          >
            {error}
          </p>
        )}
        <Submit busy={busy} label={action} />
      </form>
    </Sheet>
  );
}

/** A link has an address in front of the code. */
function CopyRow({
  label,
  code,
  prefix = "",
}: {
  label: string;
  code: string | undefined;
  prefix?: string;
}) {
  const shown = useSettlingText(code);
  const value = prefix + (code && prefix ? code : shown);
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
          disabled={!code}
          onClick={copy}
          className="-ml-0.5 h-14 min-w-24 px-3"
        >
          <span key={state} className="dash-swap inline-block">
            {state}
          </span>
        </Button>
      </div>
    </div>
  );
}

/** The codes and links that let people in. People are managed on the canvas. */
export function ShareSheet({
  room,
  ...sheet
}: SheetProps & {
  room: RoomEntry;
}) {
  const { data, error: problem } = useQuery(inviteQuery(room.id));
  const codes = isRefusal(problem) ? undefined : data;
  const error =
    problem && !codes
      ? apiErrorMessage(problem, "The invite could not be loaded.")
      : "";
  const [role, setRole] = useState<JoinRole>("EDITOR");
  return (
    <Sheet title="Share canvas" {...sheet}>
      <p className="mb-5 truncate text-(--hint)">{room.name}</p>
      {error && <p role="alert">{error}</p>}
      {!error && (
        <div className="flex flex-col gap-4">
          <div>
            <p className="mb-2 font-bold">People who join with this</p>
            <ToggleGroup
              type="single"
              aria-label="People who join with this"
              className="grid grid-cols-2 border-2 border-(--ink)"
              value={role}
              onValueChange={(next) => next && setRole(next as JoinRole)}
            >
              {JOIN_ROLES.map(({ value, label }) => (
                <ToggleGroupItem key={value} value={value}>
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <CopyRow
            key={`code ${role}`}
            label="Room code"
            code={codes?.[role]}
          />
          <CopyRow
            key={`link ${role}`}
            label="Invite link"
            prefix={`${window.location.origin}/join/`}
            code={codes?.[role]}
          />
          {room.role === "OWNER" && (
            <p className="text-[15px] text-(--hint)">
              To change what someone can do, or get a new code, open the canvas
              and press Share.
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
