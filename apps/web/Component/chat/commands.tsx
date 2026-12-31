"use client";

import { useEffect, useState } from "react";
import type { ChatCommand } from "@repo/common/chat";
import { cn } from "@/lib/utils";
import axios from "../axios";
import { BACKEND_URL } from "../Config";
import { KEY_PROVIDERS, useOwnKey } from "../ai/ownKey";

const COMMANDS: Array<{ command: ChatCommand; description: string }> = [
  { command: "draw", description: "Describe it and get editable shapes" },
  { command: "improve", description: "Tidy the drawing you selected" },
  { command: "solve", description: "Get the answer to what you selected" },
];
export const OWN_KEY = "own-key";
export type CommandOption = ChatCommand | typeof OWN_KEY;

/**
 * What is being looked for while a message starts with "/" and no command is
 * chosen yet. Null when there is nothing to choose.
 */
export function commandQuery(draft: string) {
  const match = /^\/(\S*)(\s[\s\S]*)?$/.exec(draft);
  if (!match || (match[1] && match[2] !== undefined)) return null;
  return match[1]!.toLowerCase();
}

/** The commands that match, then the way to use your own key. */
export const commandOptions = (query: string): CommandOption[] => [
  ...COMMANDS.filter(({ command }) => command.startsWith(query)).map(
    ({ command }) => command,
  ),
  OWN_KEY,
];

/** The command a message is for, once it is chosen, and what comes after it. */
export function chosenCommand(draft: string) {
  const match = /^\/(draw|improve|solve)\s([\s\S]*)$/.exec(draft);
  return match
    ? { command: match[1] as ChatCommand, rest: match[2]! }
    : { command: null, rest: draft };
}

export function Command({ children }: { children: string }) {
  return (
    <span className="bg-(--mark) box-decoration-clone px-1.5 py-0.5 font-bold text-(--on-mark)">
      {children}
    </span>
  );
}

type Quota = { limit: number; remaining: number };

export function CommandList({
  id,
  options,
  active,
  onActive,
  onChoose,
}: {
  id: string;
  options: CommandOption[];
  active: number;
  onActive: (index: number) => void;
  onChoose: (option: CommandOption) => void;
}) {
  const ownKey = useOwnKey();
  const [quota, setQuota] = useState<Quota | null>(null);
  useEffect(() => {
    let current = true;
    axios
      .get<Quota>(`${BACKEND_URL}/api/ai/quota`)
      .then(({ data }) => current && setQuota(data))
      // The server enforces the limit anyway, so this is only left out.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);
  return (
    <ul
      id={id}
      // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a list of options, chosen from the message box.
      role="listbox"
      aria-label="AI commands"
      className="shrink-0 border-t-2 border-(--line)"
    >
      {options.map((option, index) => {
        const item = COMMANDS.find(({ command }) => command === option);
        return (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the message box handles the keys.
          // biome-ignore lint/a11y/useFocusableInteractive: the focus stays in the message box.
          <li
            key={option}
            id={`${id}-${option}`}
            // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: an option of the list.
            role="option"
            aria-selected={index === active}
            // Keeps the focus, and the keyboard of phones, in the message.
            onPointerDown={(event) => event.preventDefault()}
            onPointerMove={() => index !== active && onActive(index)}
            onClick={() => onChoose(option)}
            className={cn(
              "flex min-h-11 cursor-pointer items-center px-3.5 py-2 text-sm max-md:text-base",
              index === active && "bg-(--ink)/8",
              !item && "border-t border-(--soft)",
            )}
          >
            {item ? (
              <>
                <span className="w-[92px] shrink-0 max-md:w-[104px]">
                  <Command>{`/${item.command}`}</Command>
                </span>
                {item.description}
              </>
            ) : (
              <>
                <span className="flex-1">Use your own AI key…</span>
                <span className="text-xs text-(--hint)">
                  {ownKey
                    ? `Using ${KEY_PROVIDERS[ownKey.provider].name}`
                    : quota
                      ? `${quota.remaining} of ${quota.limit} left today`
                      : ""}
                </span>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
