"use client";

import { isLight } from "@repo/canvas-engine";
import {
  DEFAULT_BACKGROUND,
  LIGHT_BACKGROUND,
  type CanvasBackground,
} from "../canvas Logic/types";
import { Button, Choices, Panel } from "./controls";
import { ColorRow, Section } from "./StylePanel";

const COLORS: Array<[string, string]> = [
  [LIGHT_BACKGROUND.color, "White"],
  ["#faf5e6", "Cream"],
  ["#e5e7eb", "Light gray"],
  [DEFAULT_BACKGROUND.color, "Black"],
  ["#1f1f23", "Charcoal"],
  ["#0b1a33", "Navy"],
  ["#0c2420", "Forest"],
  ["#241433", "Plum"],
  ["#2a1a12", "Coffee"],
];

export function BackgroundPanel({
  background,
  chosen,
  onChange,
  onReset,
  onClose,
}: {
  background: CanvasBackground;
  /** False while the background follows the theme. */
  chosen: boolean;
  onChange: (change: Partial<CanvasBackground>) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  return (
    <Panel
      title="Background"
      from="top left"
      onClose={onClose}
      className="canvas-beside top-[70px] left-[calc(0.875rem+var(--side,0px))] w-64"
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
        <p className="text-xs text-(--hint)">
          {isLight(background.color)
            ? "White lines and text look black here. "
            : ""}
          Only you see this background.
        </p>
        <Button disabled={!chosen} onClick={onReset}>
          Follow the theme
        </Button>
      </div>
    </Panel>
  );
}
