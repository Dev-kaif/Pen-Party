"use client";

import { useEffect, useState } from "react";
import {
  Circle,
  Eraser,
  Hand,
  Keyboard,
  LockOpen,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Scissors,
  Sigma,
  Slash,
  RectangleHorizontal,
  Triangle,
  Type,
} from "lucide-react";
import { order } from "./order";
import { Reveal } from "./Reveal";

const tools = [
  { key: "V", name: "Select", Icon: MousePointer2 },
  { key: "H", name: "Move around", Icon: Hand },
  { key: "P", name: "Pencil", Icon: Pencil },
  { key: "R", name: "Rectangle", Icon: RectangleHorizontal },
  { key: "O", name: "Ellipse", Icon: Circle },
  { key: "Y", name: "Triangle", Icon: Triangle },
  { key: "L", name: "Line", Icon: Slash },
  { key: "A", name: "Arrow", Icon: MoveUpRight },
  { key: "T", name: "Text", Icon: Type },
  { key: "E", name: "Eraser", Icon: Eraser },
  { key: "X", name: "Scissors", Icon: Scissors },
  { key: "M", name: "Equation", Icon: Sigma },
  { key: "Q", name: "Keep tool on", Icon: LockOpen },
  { key: "?", name: "All shortcuts", Icon: Keyboard },
];

export function ToolKeys() {
  // Pressing a letter picks its tool here too.
  const [picked, setPicked] = useState<string>();
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toUpperCase();
      if (tools.some((tool) => tool.key === key)) setPicked(key);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <section id="tools" className="landing-wrap pt-[136px] pb-[136px]">
      <Reveal className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <h2 className="landing-rise landing-h2">One key per tool</h2>
        <p
          style={order(1)}
          className="landing-rise landing-text max-w-[420px] lg:w-[420px]"
        >
          Your hand stays on the drawing. Press a letter and the tool changes.
        </p>
      </Reveal>
      <Reveal
        as="ul"
        className="mt-12 grid grid-cols-4 pt-0.5 pl-0.5 lg:grid-cols-7"
      >
        {tools.map(({ key, name, Icon }, i) => (
          <li
            key={key}
            data-picked={picked === key || undefined}
            style={order(i)}
            className="landing-key -mt-0.5 -ml-0.5 flex flex-col justify-between gap-1.5 border-2 border-(--ink) p-2.5 md:h-[180px] md:p-[18px]"
          >
            <Icon aria-hidden className="size-[22px]" />
            <kbd className="font-[inherit] text-[36px] leading-none font-bold md:text-[60px]">
              {key}
            </kbd>
            <span className="text-sm leading-[18px] md:text-[17px]">
              {name}
            </span>
          </li>
        ))}
      </Reveal>
    </section>
  );
}
