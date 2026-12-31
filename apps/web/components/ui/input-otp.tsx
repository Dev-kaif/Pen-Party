"use client";

import * as React from "react";
import { OTPInput, OTPInputContext } from "input-otp";
import { cn } from "@/lib/utils";

const InputOTP = React.forwardRef<
  React.ElementRef<typeof OTPInput>,
  React.ComponentPropsWithoutRef<typeof OTPInput>
>(({ containerClassName, ...props }, ref) => (
  <OTPInput
    ref={ref}
    containerClassName={cn("w-full", containerClassName)}
    {...props}
  />
));
InputOTP.displayName = "InputOTP";

/** One box. The next one to fill is highlighted. */
function InputOTPSlot({
  index,
  placeholder,
}: {
  index: number;
  placeholder?: string;
}) {
  const { slots } = React.useContext(OTPInputContext);
  const { char, isActive } = slots[index]!;
  return (
    <div
      className={cn(
        "dash-hand flex aspect-[82/88] items-center justify-center border-3 border-(--ink) text-5xl",
        isActive && "bg-(--mark) text-(--on-mark)",
      )}
    >
      {char ?? (
        <span aria-hidden className="text-(--hint) opacity-70">
          {placeholder}
        </span>
      )}
    </div>
  );
}

export { InputOTP, InputOTPSlot };
