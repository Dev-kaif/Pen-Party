"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, RefreshCw, UserMinus } from "lucide-react";
import { isSignedOutError } from "../axios";
import { Button, Choices, IconButton, Panel } from "../canvas-ui/controls";
import { apiErrorMessage } from "../canvas-ui/errors";
import { useConfirm } from "../confirm/confirm";
import { useNotification } from "../notification/notification";
import {
  formatCode,
  getInvite,
  listMembers,
  removeMember,
  resetInvite,
  setMemberRole,
  updateRoom,
  type Invite,
  type JoinRole,
  type Member,
  type Room,
} from "./api";

const ROLES: Array<{ value: JoinRole; label: string; content: string }> = [
  { value: "EDITOR", label: "Can edit", content: "Can edit" },
  { value: "VIEWER", label: "Can view", content: "Can view" },
];

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const text = useRef<HTMLOutputElement>(null);
  const { addNotification } = useNotification();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Some browsers block copying, so leave the text ready to copy by hand.
      getSelection()?.selectAllChildren(text.current!);
      addNotification(
        "info",
        "Your browser blocked copying. The text is selected, so you can copy it yourself.",
      );
    }
  };
  return (
    <div>
      <p className="mb-1.5 text-xs text-zinc-400">{label}</p>
      <div className="flex items-center gap-1.5">
        <output
          ref={text}
          className="min-w-0 flex-1 select-text truncate rounded-lg bg-black/30 px-2.5 py-1.5 font-mono text-[13px] text-zinc-200"
        >
          {value}
        </output>
        <Button aria-label={`Copy ${label.toLowerCase()}`} onClick={copy}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export function SharePanel({
  room,
  onClose,
}: {
  room: Room;
  onClose: () => void;
}) {
  const isOwner = room.role === "OWNER";
  const confirm = useConfirm();
  const { addNotification } = useNotification();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [busy, setBusy] = useState(false);
  /** Someone removed could come back with the code they still have. */
  const [removed, setRemoved] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    Promise.all([getInvite(room.id), isOwner ? listMembers(room.id) : []]).then(
      ([nextInvite, nextMembers]) => {
        if (!current) return;
        setInvite(nextInvite);
        setMembers(nextMembers);
      },
      (problem) =>
        current &&
        setError(apiErrorMessage(problem, "The invite could not be loaded.")),
    );
    return () => {
      current = false;
    };
  }, [room.id, isOwner]);

  const attempt = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (problem) {
      if (!isSignedOutError(problem))
        addNotification(
          "error",
          apiErrorMessage(problem, "That did not work. Try again."),
        );
    } finally {
      setBusy(false);
    }
  };
  const replaceCode = () =>
    attempt(async () => {
      setInvite(await resetInvite(room.id));
      setRemoved("");
      addNotification(
        "success",
        "New code ready. The old one stopped working.",
      );
    });

  return (
    <Panel
      title="Share this canvas"
      onClose={onClose}
      from="top right"
      className="right-4 top-[68px] max-h-[calc(100dvh-160px)] w-[340px] max-w-[calc(100vw-2rem)]"
    >
      <div className="flex flex-col gap-4 text-[13px]">
        {error && (
          <p role="alert" className="text-xs text-red-300">
            {error}
          </p>
        )}
        {!invite && !error && (
          <p role="status" className="text-xs text-zinc-500">
            Loading…
          </p>
        )}
        {invite && (
          <>
            <CopyRow
              label="Invite link"
              value={`${window.location.origin}/join/${formatCode(invite.code)}`}
            />
            <CopyRow label="Room code" value={formatCode(invite.code)} />
            {isOwner ? (
              <>
                <div>
                  <p className="mb-1.5 text-xs text-zinc-400">
                    People who join
                  </p>
                  <Choices
                    options={ROLES}
                    value={invite.joinRole}
                    onChange={(joinRole) =>
                      void attempt(async () => {
                        await updateRoom(room.id, { joinRole });
                        setInvite({ ...invite, joinRole });
                      })
                    }
                  />
                </div>
                {removed && (
                  <p className="rounded-lg bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
                    {removed} still knows the code. Get a new one to keep them
                    out.
                  </p>
                )}
                <Button
                  tone={removed ? "primary" : "default"}
                  disabled={busy}
                  onClick={async () => {
                    if (
                      removed ||
                      (await confirm({
                        title: "Get a new code?",
                        description:
                          "The old code and link stop working. People who already joined stay.",
                        action: "Get a new code",
                      }))
                    )
                      void replaceCode();
                  }}
                >
                  <RefreshCw size={14} />
                  Get a new code
                </Button>
              </>
            ) : (
              <p className="text-xs text-zinc-500">
                People who join{" "}
                {invite.joinRole === "EDITOR" ? "can edit." : "can only view."}
              </p>
            )}
          </>
        )}
        {members.length > 0 && (
          <div className="border-t border-white/[0.07] pt-3">
            <p className="mb-1 text-xs text-zinc-400">People</p>
            <ul>
              {members.map((member) => (
                <li
                  key={member.userId}
                  className="flex h-9 items-center gap-1.5"
                >
                  <span className="min-w-0 flex-1 truncate text-zinc-200">
                    {member.name}
                  </span>
                  {member.role === "OWNER" ? (
                    <span className="text-xs text-zinc-500">Owner</span>
                  ) : (
                    <>
                      <select
                        aria-label={`What ${member.name} can do`}
                        className="canvas-field w-auto py-1 text-xs"
                        disabled={busy}
                        value={member.role}
                        onChange={(event) => {
                          const role = event.target.value as JoinRole;
                          void attempt(async () => {
                            await setMemberRole(room.id, member.userId, role);
                            setMembers((all) =>
                              all.map((other) =>
                                other.userId === member.userId
                                  ? { ...other, role }
                                  : other,
                              ),
                            );
                          });
                        }}
                      >
                        {ROLES.map(({ value, label }) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <IconButton
                        label={`Remove ${member.name}`}
                        className="size-7"
                        disabled={busy}
                        onClick={async () => {
                          if (
                            await confirm({
                              title: `Remove ${member.name}?`,
                              description:
                                "They lose access to this canvas. What they drew stays.",
                              action: "Remove",
                              danger: true,
                            })
                          )
                            void attempt(async () => {
                              await removeMember(room.id, member.userId);
                              setMembers((all) =>
                                all.filter(
                                  ({ userId }) => userId !== member.userId,
                                ),
                              );
                              setRemoved(member.name);
                            });
                        }}
                      >
                        <UserMinus size={14} />
                      </IconButton>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}
