"use client";

import { useState } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { HexColorPicker } from "react-colorful";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MAX_PALETTE, MIN_PALETTE, luminance } from "@/lib/effects/palettes";
import { cn } from "@/lib/utils";

/**
 * The current palette's colours, each editable, two to eight of them.
 *
 * Removing a colour does not confirm: it is one press of undo away, and the
 * colour is a click on a preset away too. A new colour is the midpoint of the
 * two darkest, so the ramp gains a step rather than an arbitrary colour.
 */
export function PaletteEditor({
  palette,
  onChange,
  disabled,
}: {
  palette: readonly string[];
  onChange: (colors: string[]) => void;
  disabled?: boolean;
}) {
  const set = (n: number, color: string) =>
    onChange(palette.map((c, m) => (m === n ? color : c)));
  const remove = (n: number) => onChange(palette.filter((_, m) => m !== n));
  const add = () => {
    const sorted = [...palette].sort((a, b) => luminance(a) - luminance(b));
    onChange([...palette, midpoint(sorted[0], sorted[1] ?? sorted[0])]);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {palette.map((color, n) => (
        <div key={n} className="group relative">
          <SwatchPicker
            color={color}
            label={`Colour ${n + 1} of ${palette.length}`}
            disabled={disabled}
            onChange={(next) => set(n, next)}
          />
          {palette.length > MIN_PALETTE && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={`Remove colour ${n + 1}`}
                  disabled={disabled}
                  onClick={() => remove(n)}
                  className={cn(
                    "absolute -top-1.5 -right-1.5 grid size-4 cursor-pointer place-items-center rounded-full border border-stroke bg-elevated text-muted-foreground",
                    "opacity-0 transition-all duration-150 group-hover:opacity-100 focus-visible:opacity-100 hover:text-foreground active:scale-[0.94]",
                    "disabled:cursor-not-allowed",
                  )}
                >
                  <XIcon className="size-2.5" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent>Remove colour</TooltipContent>
            </Tooltip>
          )}
        </div>
      ))}

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            aria-label="Add a colour"
            disabled={disabled || palette.length >= MAX_PALETTE}
            onClick={add}
          >
            <PlusIcon className="size-4" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {palette.length >= MAX_PALETTE ? `Up to ${MAX_PALETTE} colours` : "Add a colour"}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * A swatch that opens a picker anchored to it.
 *
 * Not a native `<input type="color">`: on macOS that opens the system colour
 * panel, a separate window the page cannot place, and it lands in the top
 * left of the screen however far the swatch is from there.
 *
 * The hex field holds what is being typed, which is not always a colour yet,
 * and commits only once it parses.
 */
function SwatchPicker({
  color,
  label,
  disabled,
  onChange,
}: {
  color: string;
  label: string;
  disabled?: boolean;
  onChange: (color: string) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          className={cn(
            "grid size-9 cursor-pointer place-items-center rounded-md border border-stroke p-0.5",
            "outline-none transition-all duration-150 active:scale-[0.97]",
            "hover:border-stroke-strong aria-expanded:border-stroke-strong",
            "focus-visible:ring-[3px] focus-visible:ring-ring/50",
            "disabled:cursor-not-allowed disabled:opacity-50",
          )}
        >
          {/* The palette's own colour, which is artwork rather than chrome. */}
          <span
            aria-hidden="true"
            className="size-full rounded-sm"
            style={{ backgroundColor: color }}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent className="flex w-auto flex-col gap-3">
        <PickerBody color={color} label={label} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * Mounted when the popover opens, so the field starts from the colour each
 * time. Dragging in the picker writes the field as well as the colour, which
 * keeps the two in step without syncing one from the other.
 */
function PickerBody({
  color,
  label,
  onChange,
}: {
  color: string;
  label: string;
  onChange: (color: string) => void;
}) {
  const [draft, setDraft] = useState(color);

  return (
    <>
      <HexColorPicker
        color={color}
        onChange={(next) => {
          setDraft(next);
          onChange(next);
        }}
      />
      <Input
        aria-label={`${label}, hex`}
        value={draft}
        spellCheck={false}
        onChange={(event) => {
          const next = event.target.value.trim();
          setDraft(next);
          if (HEX.test(next)) onChange(next.toLowerCase());
        }}
        onBlur={() => setDraft(color)}
        className="text-xs tabular-nums placeholder:text-xs"
        placeholder="#000000"
      />
    </>
  );
}

function midpoint(a: string, b: string): string {
  const channel = (hex: string, n: number) =>
    Number.parseInt(hex.slice(1 + n * 2, 3 + n * 2), 16);
  return `#${[0, 1, 2]
    .map((n) =>
      Math.round((channel(a, n) + channel(b, n)) / 2)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
