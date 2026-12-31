"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Fold } from "../Fold";
import { order } from "../landing/order";

/** A box with its title in a strip on top. Boxes come in one after another. */
export function Card({
  title,
  place,
  danger,
  action,
  children,
}: {
  title: string;
  place: number;
  danger?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = `card-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section
      aria-labelledby={id}
      style={order(place)}
      className={cn(
        "dash-rise border-(--ink) max-md:border-t-3 md:border-3",
        danger && "border-(--danger)",
      )}
    >
      <div
        className={cn(
          "flex min-h-[58px] items-center justify-between gap-3 px-5 py-2 text-(--paper) md:min-h-[71px] md:px-6",
          danger ? "bg-(--danger)" : "bg-(--ink)",
        )}
      >
        <h2 id={id} className="dash-hand text-[25px] leading-tight">
          {title}
        </h2>
        {action}
      </div>
      <div className="px-5 py-5 md:p-6">{children}</div>
    </section>
  );
}

/** A name with something beside it, or above it on phones. */
export function Row({
  label,
  htmlFor,
  first,
  children,
}: {
  label: string;
  htmlFor?: string;
  first?: boolean;
  children: ReactNode;
}) {
  const Name = htmlFor ? "label" : "span";
  return (
    <div
      className={cn(
        "grid gap-x-3 gap-y-2 md:grid-cols-[144px_1fr] md:items-start",
        !first && "mt-4 border-t-2 border-dashed border-(--faint) pt-4",
      )}
    >
      <Name
        htmlFor={htmlFor}
        className="text-[14px] leading-5 font-bold tracking-[0.04em] text-(--hint) uppercase md:flex md:min-h-12 md:items-center"
      >
        {label}
      </Name>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** What is wrong, sliding open under a field. It can be read as it leaves. */
export function Problem({ id, children }: { id: string; children?: string }) {
  const [last, setLast] = useState(children);
  if (children && children !== last) setLast(children);
  return (
    <Fold open={!!children}>
      <p
        id={id}
        role="alert"
        className="pt-2 text-[15px] font-medium text-(--danger)"
      >
        {last}
      </p>
    </Fold>
  );
}

export function TextInput({
  problem,
  id,
  ...props
}: ComponentProps<"input"> & { id: string; problem?: string }) {
  return (
    <>
      <Input
        id={id}
        aria-invalid={!!problem}
        aria-describedby={problem ? `${id}-note` : undefined}
        className="h-13 border-(--rule) px-3.5 md:h-12"
        {...props}
      />
      <Problem id={`${id}-note`}>{problem}</Problem>
    </>
  );
}

export function PasswordInput({
  isNew,
  ...props
}: Omit<ComponentProps<typeof TextInput>, "type"> & { isNew?: boolean }) {
  return (
    <TextInput
      type="password"
      maxLength={128}
      autoComplete={isNew ? "new-password" : "current-password"}
      {...props}
    />
  );
}

export function Badge({
  children,
  quiet,
}: {
  children: string;
  quiet?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-[30px] shrink-0 items-center gap-1.5 border-2 px-3 text-[14px] font-bold",
        quiet
          ? "border-(--rule) text-(--hint)"
          : "border-(--ok) bg-(--ok-paper) text-(--ok-ink)",
      )}
    >
      {children === "Verified" && (
        <Check aria-hidden size={14} strokeWidth={3} />
      )}
      {children}
    </span>
  );
}

/** An outlined button. It keeps its width while it is busy. */
export function SmallButton({
  busy,
  danger,
  large,
  className,
  children,
  ...props
}: ComponentProps<"button"> & {
  busy?: boolean;
  danger?: boolean;
  /** For what a box is about, rather than one line in it. */
  large?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      data-danger={danger || undefined}
      className={cn(
        "canvas-press account-button relative inline-flex shrink-0 cursor-pointer items-center justify-center border-2 font-medium whitespace-nowrap disabled:cursor-wait",
        large
          ? "h-13 px-6 text-[17px] md:h-11"
          : "h-11 px-4 text-[15px] md:h-[38px]",
        className,
      )}
      {...props}
    >
      <span className={cn(busy && "opacity-0")}>{children}</span>
      {busy && (
        <LoaderCircle
          aria-label="One moment"
          className="absolute size-5 animate-spin [animation-duration:600ms]"
        />
      )}
    </button>
  );
}
