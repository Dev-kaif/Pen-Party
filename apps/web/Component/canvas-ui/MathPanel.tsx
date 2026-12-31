"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, PenLine, Play, RotateCcw } from "lucide-react";
import {
  MATH_PRESETS,
  SIMULATION_ASSUMPTIONS,
  SIMULATION_PRESETS,
  sampleMath,
  type MathDefinition,
} from "@repo/math-engine";
import { useNotification } from "../notification/notification";
import type { CanvasControls } from "../canvas Logic";
import { DRAW_SPEEDS } from "../canvas Logic/types";
import { Button, Choices, IconButton, Panel } from "./controls";
import { useCanvasEvent } from "./hooks";

const MODES: Array<[MathDefinition["mode"], string]> = [
  ["cartesian", "y = f(x)"],
  ["polar", "Polar"],
  ["parametric", "Parametric"],
  ["implicit", "Implicit"],
];
const PLACEHOLDERS: Record<MathDefinition["mode"], string[]> = {
  cartesian: ["sin(x)"],
  polar: ["1 + cos(theta)"],
  parametric: ["x(t), such as cos(t)", "y(t), such as sin(t)"],
  implicit: ["x^2 + y^2 - 9"],
};

function firstPlot(): MathDefinition {
  const preset = MATH_PRESETS.Sine!;
  return structuredClone({
    ...preset,
    variables: { ...preset.variables, a: 1 },
  });
}

/** Edits the selected plot when there is one, and otherwise builds a new one. */
export function MathPanel({
  controls,
  selected,
  drawSpeed,
  onDrawSpeed,
  onClose,
}: {
  controls: CanvasControls;
  selected: MathDefinition | null;
  drawSpeed: number;
  onDrawSpeed: (speed: number) => void;
  onClose: () => void;
}) {
  const { addNotification } = useNotification();
  const [definition, setDefinition] = useState(() => selected ?? firstPlot());
  const [edited, setEdited] = useState(false);
  const [source, setSource] = useState(selected);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timeRef = useRef(0);

  // Follows the selection on the canvas.
  if (source !== selected) {
    setSource(selected);
    if (selected) {
      setDefinition(selected);
      setEdited(false);
      setTime(0);
      setPlaying(false);
    }
  }

  let error = "";
  try {
    sampleMath(definition);
  } catch (problem) {
    error = problem instanceof Error ? problem.message : "Invalid expression";
  }
  const { animation } = definition;
  // A plot that is already on the canvas animates in place.
  const previewing = !selected && !error;

  useEffect(() => {
    timeRef.current = time;
  }, [time]);

  useEffect(() => {
    controls.previewMathematicalElement(previewing ? definition : null, time);
  }, [controls, previewing, definition, time]);
  useEffect(() => () => controls.previewMathematicalElement(null), [controls]);

  useCanvasEvent("simulation-time", (detail) => {
    if (!selected) return;
    setTime(detail.time);
    setPlaying(detail.playing);
  });

  useEffect(() => {
    if (!previewing || !playing || !animation) return;
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const next =
        timeRef.current +
        Math.min(0.1, (now - previous) / 1000) * animation.speed;
      previous = now;
      if (!animation.loop && next >= animation.duration) {
        setTime(animation.duration);
        setPlaying(false);
      } else setTime(next % animation.duration);
    }, 33);
    return () => clearInterval(timer);
  }, [previewing, playing, animation]);

  const update = (change: Partial<MathDefinition>) => {
    setEdited(true);
    setDefinition((current) => ({ ...current, ...change }));
  };
  const updateAnimation = (
    change: Partial<NonNullable<MathDefinition["animation"]>>,
  ) => animation && update({ animation: { ...animation, ...change } });

  const loadPreset = (key: string) => {
    const [kind, name] = key.split(":") as [string, string];
    const preset = (kind === "plot" ? MATH_PRESETS : SIMULATION_PRESETS)[name];
    if (!preset) return;
    setPlaying(kind === "simulation" && !selected);
    setTime(0);
    setEdited(true);
    setDefinition(structuredClone(preset));
  };

  const control = (action: "play" | "pause" | "restart") => {
    if (action === "restart") setTime(0);
    // Replaying a finished run starts it over.
    else if (
      action === "play" &&
      animation &&
      !animation.loop &&
      time >= animation.duration
    )
      setTime(0);
    setPlaying(action !== "pause");
    if (selected) controls.controlSelectedSimulation(action);
  };

  return (
    <Panel
      title={selected ? "Edit plot" : "Math and simulations"}
      onClose={onClose}
      from="top left"
      className="canvas-beside left-[calc(1rem+var(--side,0px))] top-[68px] max-h-[calc(100dvh-220px)] w-[300px] max-w-[calc(100vw-2rem)]"
    >
      <div className="flex flex-col gap-3 text-[13px]">
        <select
          aria-label="Start from an example"
          className="canvas-field"
          value=""
          onChange={(event) => loadPreset(event.target.value)}
        >
          <option value="">Start from an example…</option>
          <optgroup label="Plots">
            {Object.keys(MATH_PRESETS).map((name) => (
              <option key={name} value={`plot:${name}`}>
                {name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Simulations">
            {Object.keys(SIMULATION_PRESETS).map((name) => (
              <option key={name} value={`simulation:${name}`}>
                {name}
              </option>
            ))}
          </optgroup>
        </select>
        <select
          aria-label="Plot type"
          className="canvas-field"
          value={definition.mode}
          onChange={(event) => {
            const mode = event.target.value as MathDefinition["mode"];
            const [first = "", second = ""] = definition.expressions;
            update({
              mode,
              expressions: mode === "parametric" ? [first, second] : [first],
            });
          }}
        >
          {MODES.map(([mode, label]) => (
            <option key={mode} value={mode}>
              {label}
            </option>
          ))}
        </select>
        {PLACEHOLDERS[definition.mode].map((placeholder, index) => (
          <input
            key={index}
            aria-label={index ? "Second expression" : "Expression"}
            className="canvas-field font-mono"
            spellCheck={false}
            maxLength={256}
            placeholder={placeholder}
            value={definition.expressions[index] ?? ""}
            onChange={(event) => {
              const expressions = [...definition.expressions];
              expressions[index] = event.target.value;
              update({ expressions });
            }}
          />
        ))}
        {error && (
          <p role="alert" className="text-xs text-(--danger)">
            {error}
          </p>
        )}
        <div className="flex items-center gap-2 text-(--hint)">
          From
          {([0, 1] as const).map((end) => (
            <span key={end} className="contents">
              {end === 1 && "to"}
              <input
                type="number"
                aria-label={end ? "Domain end" : "Domain start"}
                className="canvas-field min-w-0"
                value={
                  Number.isFinite(definition.domain[end])
                    ? definition.domain[end]
                    : ""
                }
                onChange={(event) => {
                  const domain: [number, number] = [...definition.domain];
                  domain[end] = event.target.valueAsNumber;
                  update({ domain });
                }}
              />
            </span>
          ))}
        </div>
        {Object.entries(definition.variables).map(([name, value]) => (
          <label key={name} className="block text-xs text-(--hint)">
            <span className="flex justify-between">
              {name}
              <span className="tabular-nums text-(--ink)">{value}</span>
            </span>
            <input
              type="range"
              className="canvas-range"
              min={Math.min(-20, value)}
              max={Math.max(20, value)}
              step="0.1"
              value={value}
              onChange={(event) =>
                update({
                  variables: {
                    ...definition.variables,
                    [name]: Number(event.target.value),
                  },
                })
              }
            />
          </label>
        ))}
        <div className="flex gap-4">
          {(["axes", "grid"] as const).map((setting) => (
            <label key={setting} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="accent-(--ink)"
                checked={!!definition.settings[setting]}
                onChange={(event) =>
                  update({
                    settings: {
                      ...definition.settings,
                      [setting]: event.target.checked,
                    },
                  })
                }
              />
              {setting === "axes" ? "Axes" : "Grid"}
            </label>
          ))}
        </div>
        {animation && (
          <div className="flex flex-col gap-2 border-t border-(--soft) pt-3">
            {SIMULATION_ASSUMPTIONS[animation.name ?? ""] && (
              <p className="text-xs leading-relaxed text-(--hint)">
                {SIMULATION_ASSUMPTIONS[animation.name ?? ""]}
              </p>
            )}
            <div className="flex items-center gap-1">
              <IconButton
                label={playing ? "Pause" : "Play"}
                className="size-8"
                onClick={() => control(playing ? "pause" : "play")}
              >
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </IconButton>
              <IconButton
                label="Restart"
                className="size-8"
                onClick={() => control("restart")}
              >
                <RotateCcw size={15} />
              </IconButton>
              <input
                type="range"
                aria-label="Time"
                className="canvas-range min-w-0 flex-1"
                min={0}
                max={animation.duration}
                step="0.01"
                value={Math.min(time, animation.duration)}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setTime(next);
                  setPlaying(false);
                  if (selected)
                    controls.controlSelectedSimulation("seek", next);
                }}
              />
              <span className="w-11 text-right text-xs tabular-nums text-(--hint)">
                {time.toFixed(1)}s
              </span>
            </div>
            <label className="flex items-center gap-3 text-xs text-(--hint)">
              Playback speed
              <input
                type="range"
                className="canvas-range min-w-0 flex-1"
                min="0.25"
                max="3"
                step="0.25"
                value={animation.speed}
                onChange={(event) =>
                  updateAnimation({ speed: Number(event.target.value) })
                }
              />
              <span className="w-9 text-right tabular-nums">
                {animation.speed}×
              </span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="accent-(--ink)"
                checked={animation.loop}
                onChange={(event) =>
                  updateAnimation({ loop: event.target.checked })
                }
              />
              Loop
            </label>
          </div>
        )}
        <div role="group" aria-label="Drawing speed">
          <p className="mb-1.5 text-xs text-(--hint)">Drawing speed</p>
          <Choices<number>
            value={drawSpeed}
            onChange={onDrawSpeed}
            options={DRAW_SPEEDS.map((value) => ({
              value,
              label: `${value}×`,
              content: `${value}×`,
            }))}
          />
        </div>
        {selected ? (
          <div className="flex flex-wrap gap-2">
            <Button
              className="w-full"
              onClick={() => controls.replaySelectedPlots()}
            >
              <PenLine size={14} />
              Replay drawing
            </Button>
            <Button
              tone="primary"
              className="flex-1"
              disabled={!!error || !edited}
              onClick={() => {
                if (controls.updateSelectedMath(definition)) setEdited(false);
              }}
            >
              Update plot
            </Button>
            <Button
              title="Turns the plot into a plain path you can reshape"
              onClick={() => {
                if (controls.convertSelectedMath())
                  addNotification("success", "Plot converted to a path.");
              }}
            >
              Convert to path
            </Button>
          </div>
        ) : (
          <>
            <p className="text-xs text-(--hint)">
              Drag the dotted preview to choose where it goes.
            </p>
            <Button
              tone="primary"
              disabled={!!error}
              onClick={() => controls.addMathematicalElement(definition)}
            >
              Plot
            </Button>
          </>
        )}
      </div>
    </Panel>
  );
}
