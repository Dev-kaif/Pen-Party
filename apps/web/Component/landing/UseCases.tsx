"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Drawing } from "./Drawing";
import { Highlight, isKeyboard } from "./Highlight";
import { scenes } from "./scenes";

export function UseCases() {
  const [active, setActive] = useState(0);
  const [instant, setInstant] = useState(false);
  const [touched, setTouched] = useState(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const { id, label, Scene } = scenes[active]!;

  function choose(next: number, byKey: boolean) {
    if (next === active) return;
    setActive(next);
    setInstant(byKey);
    setTouched(true);
  }

  function onKeyDown(event: KeyboardEvent) {
    const last = scenes.length - 1;
    const next = {
      ArrowRight: active === last ? 0 : active + 1,
      ArrowLeft: active === 0 ? last : active - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    choose(next, true);
    tabs.current[next]?.focus();
  }

  return (
    <section id="uses" className="landing-wrap pt-[72px]">
      <h2 className="sr-only">What people use it for</h2>
      <div className="border-3 border-(--ink)">
        <div
          role="tablist"
          aria-label="Uses"
          onKeyDown={onKeyDown}
          className="relative grid grid-cols-2 border-b-3 border-(--ink) md:grid-cols-4"
        >
          <Highlight
            at={active}
            instant={instant}
            className="landing-highlight-grid h-16 w-1/2 md:w-1/4"
          />
          {scenes.map((scene, i) => (
            <button
              key={scene.id}
              ref={(node) => {
                tabs.current[i] = node;
              }}
              type="button"
              role="tab"
              id={`use-${scene.id}`}
              aria-selected={i === active}
              aria-controls="use-panel"
              tabIndex={i === active ? 0 : -1}
              onClick={(event) => choose(i, isKeyboard(event))}
              className="landing-choice h-16 text-[21px] tracking-[-0.02em]"
            >
              {scene.name}
            </button>
          ))}
        </div>
        <div
          id="use-panel"
          role="tabpanel"
          aria-labelledby={`use-${id}`}
          className="bg-(--stage)"
        >
          <Drawing
            key={id}
            viewBox="0 0 1290 654"
            label={label}
            step={touched ? 25 : 60}
            instant={instant}
            className="block h-auto w-full"
          >
            <Scene />
          </Drawing>
        </div>
      </div>
    </section>
  );
}
