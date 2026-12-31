"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { isSignedOutError } from "../axios";
import { Button, Choices, Panel } from "../canvas-ui/controls";
import { apiErrorMessage } from "../canvas-ui/errors";
import { useConfirm } from "../confirm/confirm";
import { useNotification } from "../notification/notification";
import {
  JOIN_ROLES,
  formatCode,
  removeMember,
  resetInvite,
  setMemberRole,
  type JoinRole,
  type Member,
  type Room,
} from "./api";
import { inviteQuery, membersQuery, update } from "./queries";
import { isRefusal } from "../QueryProvider";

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
  const client = useQueryClient();
  const invite = useQuery(inviteQuery(room.id));
  const people = useQuery({ ...membersQuery(room.id), enabled: isOwner });
  // What someone may no longer see is not shown from memory either.
  const codes = isRefusal(invite.error) ? undefined : invite.data;
  const members = (isOwner && people.data) || [];
  const problem =
    (!codes && invite.error) || (isOwner && !people.data && people.error);
  const error =
    problem && apiErrorMessage(problem, "The invite could not be loaded.");
  /** Which of the two codes is shown. */
  const [inviteRole, setInviteRole] = useState<JoinRole>("EDITOR");
  const [busy, setBusy] = useState(false);
  /**
   * Someone who lost access could get it back with a code they still have.
   * Without a role, that goes for both codes.
   */
  const [leak, setLeak] = useState<{ name: string; role?: JoinRole } | null>(
    null,
  );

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
      // They may have left, or joined from another tab.
      void client.invalidateQueries(membersQuery(room.id));
    } finally {
      setBusy(false);
    }
  };
  const replaceCodes = (role?: JoinRole) =>
    attempt(async () => {
      const next = await resetInvite(room.id, role);
      await update(client, inviteQuery(room.id), () => next);
      setLeak((leak) => (!role || leak?.role === role ? null : leak));
      addNotification(
        "success",
        role
          ? "New code ready. The old one stopped working."
          : "New codes ready. The old ones stopped working.",
      );
    });
  const newCode = async () => {
    const [does, other] =
      inviteRole === "EDITOR" ? ["editing", "viewing"] : ["viewing", "editing"];
    if (
      await confirm({
        title: `Get a new code for ${does}?`,
        description: `The old code and link for ${does} stop working. The ones for ${other} still work, and people who already joined stay.`,
        action: "Get a new code",
      })
    )
      void replaceCodes(inviteRole);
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
          await update<Member[]>(client, membersQuery(room.id), (all) =>
            all.filter(({ userId }) => userId !== member.userId),
          );
          setLeak({ name: member.name });
        });
      return;
    }
    const role = choice as JoinRole;
    void attempt(async () => {
      await setMemberRole(room.id, member.userId, role);
      await update<Member[]>(client, membersQuery(room.id), (all) =>
        all.map((other) =>
          other.userId === member.userId ? { ...other, role } : other,
        ),
      );
      if (role === "VIEWER")
        // Editors can see both codes, but only this one gives more again.
        setLeak((leak) =>
          leak && !leak.role ? leak : { name: member.name, role: "EDITOR" },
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
          {!codes && !error && (
            <p role="status" className="text-(--hint)">
              Loading…
            </p>
          )}
          {codes && (
            <>
              <div>
                <p className="mb-2 text-(--hint)">People who join with this</p>
                <Choices
                  options={JOIN_ROLES.map((role) => ({
                    ...role,
                    content: role.label,
                  }))}
                  value={inviteRole}
                  onChange={setInviteRole}
                />
              </div>
              <CodeBoxes code={codes[inviteRole]} />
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
              {/* New buttons for each code, so "Copied" never carries over. */}
              <div key={codes[inviteRole]} className="flex gap-2">
                <CopyButton
                  primary
                  label="Copy link"
                  value={`${window.location.origin}/join/${formatCode(codes[inviteRole])}`}
                />
                <CopyButton
                  label="Copy code"
                  value={formatCode(codes[inviteRole])}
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
              {leak && (
                <div className="flex flex-col gap-2 bg-(--mark) p-3 text-(--on-mark)">
                  <p>
                    {leak.role
                      ? `${leak.name} can edit again with the editing code, if they still have it.`
                      : `${leak.name} can come back with a code they still have.`}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void replaceCodes(leak.role)}
                    className="cursor-pointer self-start text-left font-bold underline underline-offset-4"
                  >
                    {leak.role
                      ? "Replace the editing code"
                      : "Replace both codes"}
                  </button>
                </div>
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
                      {JOIN_ROLES.map(({ value, label }) => (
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
