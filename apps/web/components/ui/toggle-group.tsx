"use client";

import * as React from "react";
import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group";
import { cn } from "@/lib/utils";

const ToggleGroup = React.forwardRef<
  React.ElementRef<typeof ToggleGroupPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Root>
>(({ className, children, ...props }, ref) => {
  const patch = React.useRef<HTMLSpanElement>(null);
  const { value } = props;
  // The options differ in width, so the patch is told where the chosen one is.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the patch moves when the choice does.
  React.useLayoutEffect(() => {
    const root = patch.current?.parentElement;
    if (!root) return;
    const place = () => {
      const on = root.querySelector<HTMLElement>('[data-state="on"]');
      if (!on || !patch.current) return;
      const right = root.clientWidth - on.offsetLeft - on.offsetWidth;
      patch.current.style.clipPath = `inset(0 ${right}px 0 ${on.offsetLeft}px)`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(root);
    return () => observer.disconnect();
  }, [value]);
  return (
    <ToggleGroupPrimitive.Root
      ref={ref}
      className={cn("relative isolate", className)}
      {...props}
    >
      <span ref={patch} aria-hidden className="toggle-patch" />
      {children}
    </ToggleGroupPrimitive.Root>
  );
});
ToggleGroup.displayName = ToggleGroupPrimitive.Root.displayName;

const ToggleGroupItem = React.forwardRef<
  React.ElementRef<typeof ToggleGroupPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Item>
>(({ className, ...props }, ref) => (
  <ToggleGroupPrimitive.Item
    ref={ref}
    className={cn(
      "h-[52px] min-w-[58px] cursor-pointer px-[18px] text-[17px] font-bold transition-colors duration-150 data-[state=on]:text-(--paper)",
      className,
    )}
    {...props}
  />
));
ToggleGroupItem.displayName = ToggleGroupPrimitive.Item.displayName;

export { ToggleGroup, ToggleGroupItem };
