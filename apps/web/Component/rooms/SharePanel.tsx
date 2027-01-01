"use client";

import { useState, type CSSProperties } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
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
import { CodeBoxes } from "./CodeBoxes";
import { inviteQuery, membersQuery, update } from "./queries";
import { isRefusal } from "../QueryProvider";

function CopyButton({
  label,
  value,
  primary,
  className,
}: {
  label: string;
  /** Not there while it is still loading. */
  value: string | undefined;
  primary?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const { addNotification } = useNotification();
  const copy = async () => {
    if (!value) return;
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
      disabled={!value}
      onClick={copy}
    >
      {copied ? "Copied" : label}
    </Button>
  );
}

function RoleMenu({
  member,
  disabled,
  onChoose,
}: {
  member: Member;
  disabled: boolean;
  onChoose: (choice: string) => void;
}) {
  const item =
    "flex h-9 cursor-pointer items-center gap-2 px-2.5 text-sm font-bold outline-none data-[highlighted]:bg-(--mark) data-[highlighted]:text-(--on-mark) max-md:h-12";
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger
        aria-label={`What ${member.name} can do`}
        disabled={disabled}
        className="canvas-press flex h-8 items-center gap-1 pl-2 text-(--hint) hover:text-(--ink) data-[state=open]:text-(--ink) max-md:h-11"
      >
        {JOIN_ROLES.find(({ value }) => value === member.role)?.label}
        <ChevronDown size={14} aria-hidden />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          style={
            {
              "--from": "var(--radix-dropdown-menu-content-transform-origin)",
            } as CSSProperties
          }
          className="canvas-panel canvas-pop z-[60] min-w-40 p-1"
        >
          <Dropdown.RadioGroup value={member.role} onValueChange={onChoose}>
            {JOIN_ROLES.map(({ value, label }) => (
              <Dropdown.RadioItem key={value} value={value} className={item}>
                <span className="flex-1">{label}</span>
                <Dropdown.ItemIndicator>
                  <Check size={15} aria-hidden />
                </Dropdown.ItemIndicator>
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
          <Dropdown.Separator className="mx-2 my-1 h-px bg-(--soft)" />
          <Dropdown.Item
            onSelect={() => onChoose("REMOVE")}
            className={cn(item, "text-(--danger)")}
          >
            Remove…
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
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
  const code = codes?.[inviteRole];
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
          {!error && (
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
              <CodeBoxes code={code} />
              {isOwner && (
                <button
                  type="button"
                  disabled={busy || !code}
                  onClick={newCode}
                  className="cursor-pointer self-start text-(--hint) underline underline-offset-4 max-md:hidden"
                >
                  Get a new code
                </button>
              )}
              {/* New buttons for each code, so "Copied" never carries over. */}
              <div key={code} className="flex gap-2">
                <CopyButton
                  primary
                  label="Copy link"
                  value={
                    code && `${window.location.origin}/join/${formatCode(code)}`
                  }
                />
                <CopyButton
                  label="Copy code"
                  value={code && formatCode(code)}
                  className={isOwner ? "max-md:hidden" : ""}
                />
                {isOwner && (
                  <Button
                    disabled={busy || !code}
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
                    <RoleMenu
                      member={member}
                      disabled={busy}
                      onChoose={(choice) => void changeMember(member, choice)}
                    />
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
