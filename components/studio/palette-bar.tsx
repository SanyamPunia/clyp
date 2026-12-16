"use client";

import { WandSparklesIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PALETTES } from "@/lib/effects/palettes";
import { cn } from "@/lib/utils";

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((c, n) => c === b[n]);

/**
 * The palettes along the bottom of the canvas. One press recolours the
 * effect. A preset carries its colours as a strip and its name as a tooltip,
 * since a strip of colour says more than the word for it.
 *
 * A radiogroup with one stop and the arrows inside it, like the editor's
 * chip pills. A palette edited away from every preset leaves none checked,
 * so the first preset takes the stop.
 */
export function PaletteBar({
  palette,
  onChange,
  onFromPicture,
  disabled,
}: {
  palette: readonly string[];
  onChange: (colors: string[]) => void;
  onFromPicture: () => void;
  disabled?: boolean;
}) {
  const current = PALETTES.findIndex((p) => same(p.colors, palette));
  const stop = current === -1 ? 0 : current;

  const move = (from: number, by: number) => {
    const next = (from + by + PALETTES.length) % PALETTES.length;
    onChange([...PALETTES[next].colors]);
    document.getElementById(`palette-${PALETTES[next].id}`)?.focus();
  };

  return (
    <div className="flex items-center gap-2">
      <div
        role="radiogroup"
        aria-label="Palette"
        className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto p-1"
      >
        {PALETTES.map((preset, n) => (
          <Tooltip key={preset.id}>
            <TooltipTrigger asChild>
              <button
                id={`palette-${preset.id}`}
                type="button"
                role="radio"
                aria-checked={n === current}
                aria-label={preset.label}
                tabIndex={n === stop ? 0 : -1}
                disabled={disabled}
                onClick={() => onChange([...preset.colors])}
                onKeyDown={(event) => {
                  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                    event.preventDefault();
                    move(n, 1);
                  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                    event.preventDefault();
                    move(n, -1);
                  }
                }}
                className={cn(
                  "flex h-7 w-14 shrink-0 cursor-pointer overflow-hidden rounded-md border border-stroke",
                  "outline-none transition-all duration-150 active:scale-[0.97]",
                  "focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                  n === current
                    ? "ring-2 ring-selected ring-offset-2 ring-offset-panel"
                    : "hover:border-stroke-strong",
                )}
              >
                {preset.colors.map((color) => (
                  <span
                    key={color}
                    aria-hidden="true"
                    className="h-full flex-1"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </button>
            </TooltipTrigger>
            <TooltipContent>{preset.label}</TooltipContent>
          </Tooltip>
        ))}
      </div>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="sm" onClick={onFromPicture} disabled={disabled}>
            <WandSparklesIcon className="size-3.5" aria-hidden="true" />
            From picture
          </Button>
        </TooltipTrigger>
        <TooltipContent>Build a palette from the picture&apos;s own colours</TooltipContent>
      </Tooltip>
    </div>
  );
}
