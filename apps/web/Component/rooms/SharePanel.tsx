"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { isSignedOutError } from "../axios";
import { Button, Choices, Panel } from "../canvas-ui/controls";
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

const ROLES: Array<{ value: JoinRole; label: string }> = [
  { value: "EDITOR", label: "Can edit" },
  { value: "VIEWER", label: "Can view" },
];

/** The code, one box for each letter. The second half is highlighted. */
function CodeBoxes({ code }: { code: string }) {
  return (
    <div>
      <span className="sr-only">{formatCode(code)}</span>
      <div aria-hidden className="canvas-hand grid grid-cols-4 gap-1">
        {[...code].map((letter, i) => (
          <span
            key={i}
            className={cn(
              "flex aspect-[7/6] items-center justify-center border-2 border-(--line) text-4xl max-md:aspect-[83/78] max-md:text-5xl",
              i >= 4 && "bg-(--mark) text-(--on-mark)",
            )}
          >
            {letter}
          </span>
        ))}
      </div>
    </div>
  );
}

function CopyButton({
  label,
  value,
  primary,
  className,
}: {
  label: string;
  value: string;
  primary?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const { addNotification } = useNotification();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Some browsers block copying, so show it to copy by hand.
      addNotification("info", `Your browser blocked copying. It is ${value}`);
    }
  };
  return (
    <Button
      tone={primary ? "primary" : "default"}
      className={cn("h-11 flex-1", className)}
      onClick={copy}
    >
      {copied ? "Copied" : label}
    </Button>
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

  const newCode = async () => {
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
  };
  const changeMember = async (member: Member, choice: string) => {
    if (choice === "REMOVE") {
      if (
        await confirm({
          title: `Remove ${member.name}?`,
          description: "They lose access to this canvas. What they drew stays.",
          action: "Remove",
          danger: true,
        })
      )
        void attempt(async () => {
          await removeMember(room.id, member.userId);
          setMembers((all) =>
            all.filter(({ userId }) => userId !== member.userId),
          );
          setRemoved(member.name);
        });
      return;
    }
    const role = choice as JoinRole;
    void attempt(async () => {
      await setMemberRole(room.id, member.userId, role);
      setMembers((all) =>
        all.map((other) =>
          other.userId === member.userId ? { ...other, role } : other,
        ),
      );
    });
  };

  return (
    <>
      {/* Phones show this as a sheet over a dimmed canvas. */}
      <div
        aria-hidden
        onClick={onClose}
        className="fixed inset-0 z-40 bg-[#111110]/55 md:hidden"
      />
      <Panel
        plain
        title="Share this canvas"
        onClose={onClose}
        from="top right"
        className="top-[66px] right-3.5 max-h-[calc(100dvh-90px)] w-[334px] max-w-[calc(100vw-2rem)] max-md:max-h-[85dvh]!"
      >
        <div className="flex flex-col gap-4 text-sm">
          {error && (
            <p role="alert" className="text-(--danger)">
              {error}
            </p>
          )}
          {!invite && !error && (
            <p role="status" className="text-(--hint)">
              Loading…
            </p>
          )}
          {invite && (
            <>
              <CodeBoxes code={invite.code} />
              {removed && (
                <p className="bg-(--mark) p-3 text-(--on-mark)">
                  {removed} still knows the code. Get a new one to keep them
                  out.
                </p>
              )}
              {isOwner && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={newCode}
                  className="cursor-pointer self-start text-(--hint) underline underline-offset-4 max-md:hidden"
                >
                  Get a new code
                </button>
              )}
              <div className="flex gap-2">
                <CopyButton
                  primary
                  label="Copy link"
                  value={`${window.location.origin}/join/${formatCode(invite.code)}`}
                />
                <CopyButton
                  label="Copy code"
                  value={formatCode(invite.code)}
                  className={isOwner ? "max-md:hidden" : ""}
                />
                {isOwner && (
                  <Button
                    disabled={busy}
                    onClick={newCode}
                    className="h-11 flex-1 md:hidden"
                  >
                    New code
                  </Button>
                )}
              </div>
              {isOwner ? (
                <div>
                  <p className="mb-2 text-(--hint)">People who join</p>
                  <Choices
                    options={ROLES.map((role) => ({
                      ...role,
                      content: role.label,
                    }))}
                    value={invite.joinRole}
                    onChange={(joinRole) =>
                      void attempt(async () => {
                        await updateRoom(room.id, { joinRole });
                        setInvite({ ...invite, joinRole });
                      })
                    }
                  />
                </div>
              ) : (
                <p className="text-(--hint)">
                  People who join{" "}
                  {invite.joinRole === "EDITOR"
                    ? "can edit."
                    : "can only view."}
                </p>
              )}
            </>
          )}
          {members.length > 0 && (
            <ul className="border-t border-(--soft) pt-2">
              {members.map((member) => (
                <li
                  key={member.userId}
                  className="flex h-9 items-center gap-2.5 max-md:h-12"
                >
                  <span
                    aria-hidden
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-(--ink) text-xs font-bold text-(--paper) max-md:hidden"
                  >
                    {[...member.name][0]?.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate max-md:font-bold">
                    {member.name}
                  </span>
                  {member.role === "OWNER" ? (
                    <span className="text-(--hint)">Owner</span>
                  ) : (
                    <select
                      aria-label={`What ${member.name} can do`}
                      className="field-sizing-content cursor-pointer appearance-none bg-(--panel) text-right text-(--hint) hover:underline"
                      disabled={busy}
                      value={member.role}
                      onChange={(event) =>
                        void changeMember(member, event.target.value)
                      }
                    >
                      {ROLES.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                      <option value="REMOVE">Remove…</option>
                    </select>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
    </>
  );
}
