"use client";

/** What a new canvas says before anything is on it. */
export function EmptyState({
  phone,
  canShare,
  onExample,
  onGenerate,
}: {
  phone: boolean;
  canShare: boolean;
  onExample: () => void;
  onGenerate: () => void;
}) {
  const arrow = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 3,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <div className="canvas-empty canvas-beside pointer-events-none fixed inset-y-0 right-0 left-(--side,0px) z-[5] text-(--ink)">
      <div className="flex h-full flex-col items-center justify-center px-6 pb-12 text-center [@media(max-height:560px)]:pb-4">
        <p className="text-[clamp(40px,5.3vw,76px)] leading-[0.95] font-bold tracking-[-0.06em] [@media(max-height:560px)]:text-4xl">
          Start something
          <br />
          <span className="ink-mark canvas-wipe inline-block">together</span>
        </p>
        <p className="mt-6 max-w-lg text-base text-(--hint) [@media(max-height:560px)]:hidden">
          Pick a tool below, paste an image or SVG, or invite people with Share.
        </p>
        <div className="pointer-events-auto mt-7 flex flex-wrap justify-center gap-2.5 [@media(max-height:560px)]:mt-4">
          <button
            type="button"
            onClick={onExample}
            className="canvas-press h-10 bg-(--ink) px-4 text-sm font-bold text-(--paper)"
          >
            Open an example canvas
          </button>
          <button
            type="button"
            onClick={onGenerate}
            className="canvas-press h-10 border border-(--line) bg-(--paper) px-4 text-sm font-bold"
          >
            Generate a drawing
          </button>
        </div>
      </div>
      {!phone && (
        <div
          aria-hidden
          className="canvas-hand text-xl max-[1159px]:hidden [@media(max-height:560px)]:hidden"
        >
          {canShare && (
            <>
              <p className="absolute top-[98px] right-[126px]">
                Bring people in
              </p>
              <svg
                aria-hidden
                width="44"
                height="52"
                viewBox="0 0 44 52"
                className="absolute top-[64px] right-[76px]"
                {...arrow}
              >
                <path
                  pathLength={1}
                  className="canvas-ink"
                  d="M3 48c22 3 32-14 33-42M24 17 37 5l8 13"
                />
              </svg>
            </>
          )}
          <p className="absolute bottom-[104px] left-[calc(50%-395px)] leading-tight">
            Everything you
            <br />
            draw with
          </p>
          <svg
            aria-hidden
            width="84"
            height="56"
            viewBox="0 0 84 56"
            className="absolute bottom-[62px] left-[calc(50%-272px)]"
            {...arrow}
          >
            <path
              pathLength={1}
              className="canvas-ink"
              d="M4 5c34-3 61 17 69 46M58 37l15 14 8-20"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
