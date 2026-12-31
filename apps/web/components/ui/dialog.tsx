"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";
import { landingTheme } from "@/Component/landing/fonts";

const Dialog = DialogPrimitive.Root;

const DialogPortal = DialogPrimitive.Portal;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPortal>
    <DialogPrimitive.Overlay className="dash-shade fixed inset-0 z-50 bg-[#111110]/60" />
    <DialogPrimitive.Content
      ref={ref}
      aria-describedby={undefined}
      // Portalled out of the page, so it brings the theme's fonts with it.
      className={cn(landingTheme, "dash-sheet", className)}
      {...props}
    >
      {children}
      <DialogPrimitive.Close className="absolute top-5 right-4 flex size-11 cursor-pointer items-center justify-center">
        <X aria-hidden size={28} />
        <span className="sr-only">Close</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      "mb-6 pr-12 text-[32px] leading-none font-bold tracking-[-0.05em]",
      className,
    )}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

export { Dialog, DialogContent, DialogTitle };
