"use client";

import { isLight } from "@repo/canvas-engine";
import {
  DEFAULT_BACKGROUND,
  type CanvasBackground,
} from "../canvas Logic/types";
import { Button, Choices, Panel } from "./controls";
import { ColorRow, Section } from "./StylePanel";

const COLORS: Array<[string, string]> = [
  [DEFAULT_BACKGROUND.color, "Default"],
  ["#000000", "Black"],
  ["#1f1f23", "Charcoal"],
  ["#0b1a33", "Navy"],
  ["#0c2420", "Forest"],
  ["#241433", "Plum"],
  ["#2a1a12", "Coffee"],
  ["#ffffff", "White"],
  ["#e5e7eb", "Light gray"],
  ["#faf5e6", "Cream"],
];

export function BackgroundPanel({
  background,
  onChange,
  onClose,
}: {
  background: CanvasBackground;
  onChange: (change: Partial<CanvasBackground>) => void;
  onClose: () => void;
}) {
  const isDefault =
    background.color === DEFAULT_BACKGROUND.color &&
    background.pattern === DEFAULT_BACKGROUND.pattern;
  return (
    <Panel
      title="Background"
      from="top left"
      onClose={onClose}
      className="left-4 top-[68px] w-60"
    >
      <div className="flex flex-col gap-4">
        <Section title="Pattern">
          <Choices
            value={background.pattern}
            onChange={(pattern) => onChange({ pattern })}
            options={[
              { value: "dots", label: "Dots", content: "Dots" },
              { value: "grid", label: "Grid", content: "Grid" },
              { value: "plain", label: "Plain", content: "Plain" },
            ]}
          />
        </Section>
        <Section title="Color">
          <ColorRow
            colors={COLORS}
            picker={false}
            value={background.color}
            onChange={(color) => color && onChange({ color })}
          />
        </Section>
        <p className="text-xs text-zinc-400">
          {isLight(background.color)
            ? "White lines and text look black here. "
            : ""}
          Only you see this background.
        </p>
        <Button
          disabled={isDefault}
          onClick={() => onChange(DEFAULT_BACKGROUND)}
        >
          Reset to default
        </Button>
      </div>
    </Panel>
  );
}
