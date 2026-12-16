/**
 * The studio's palettes, and how a palette reaches a shader.
 *
 * Every effect reads the palette as a ramp from dark to light: dither steps
 * through it, halftone inks with the darkest on the lightest, ASCII draws the
 * light end on the dark one. So `packPalette` sorts by luminance whatever
 * order the colours were picked in, and an effect never has to.
 */

import type { PictureGradient } from "@/lib/palette";
import { MAX_SHADER_COLORS, hexChannels } from "@/lib/shader";

export const MIN_PALETTE = 2;
export const MAX_PALETTE = MAX_SHADER_COLORS;

export interface PalettePreset {
  id: string;
  label: string;
  colors: readonly string[];
}

/** Dark to light within each, which is the order they show in. */
export const PALETTES: readonly PalettePreset[] = [
  { id: "ink", label: "Ink", colors: ["#121212", "#f1ede4"] },
  { id: "night", label: "Night", colors: ["#0b1026", "#e8ecff"] },
  { id: "blueprint", label: "Blueprint", colors: ["#123a8c", "#dfe9ff"] },
  { id: "riso", label: "Riso", colors: ["#1d1a5e", "#ff5e7e", "#fff4e0"] },
  { id: "moss", label: "Moss", colors: ["#0f380f", "#306230", "#8bac0f", "#c4d86b"] },
  { id: "ember", label: "Ember", colors: ["#1a0a06", "#7a1f0e", "#e0552b", "#ffd28a"] },
  { id: "ocean", label: "Ocean", colors: ["#03121f", "#0b4f6c", "#20a4c3", "#bdf2ff"] },
  { id: "grey", label: "Grey", colors: ["#111111", "#555555", "#aaaaaa", "#f5f5f5"] },
  {
    id: "sunset",
    label: "Sunset",
    colors: ["#1b0f2e", "#5a1a5c", "#b6305a", "#f2734a", "#ffc46b", "#fff1c9"],
  },
  {
    id: "spectrum",
    label: "Spectrum",
    colors: ["#0a0a0a", "#3b2bd6", "#f2552c", "#1fa1e0", "#38d17a", "#f2d23c", "#ffffff"],
  },
];

export const DEFAULT_PALETTE: readonly string[] = PALETTES[0].colors;

const HEX = /^#[0-9a-f]{6}$/;

/** How light a colour reads, on the same weights the shaders use. */
export function luminance(hex: string): number {
  const [r, g, b] = hexChannels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * A palette from anywhere untrusted made safe: six-digit lowercase hexes, at
 * most `MAX_PALETTE`, at least `MIN_PALETTE`. Null when there is nothing to
 * keep, so the caller falls back to its own default.
 */
export function sanitizePalette(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const colors = raw
    .filter((c): c is string => typeof c === "string")
    .map((c) => c.toLowerCase())
    .filter((c) => HEX.test(c))
    .slice(0, MAX_PALETTE);
  return colors.length >= MIN_PALETTE ? colors : null;
}

/**
 * The palette as the shader's `u_colors`: dark to light, three floats a
 * colour, padded to the array's length with zeros.
 */
export function packPalette(colors: readonly string[]): {
  data: Float32Array;
  count: number;
} {
  const sorted = [...colors]
    .slice(0, MAX_PALETTE)
    .sort((a, b) => luminance(a) - luminance(b));
  const data = new Float32Array(MAX_PALETTE * 3);
  sorted.forEach((hex, n) => data.set(hexChannels(hex), n * 3));
  return { data, count: sorted.length };
}

function mix(hex: string, toward: string, amount: number): string {
  const a = hexChannels(hex);
  const b = hexChannels(toward);
  return `#${a
    .map((v, n) =>
      Math.round((v + (b[n] - v) * amount) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/**
 * Four steps from the picture's own colours.
 *
 * `paletteFrom` answers two hues placed for a background, one light and one
 * dark. An effect wants a ramp it can step through, so the dark one is taken
 * further down and the light one further up, which keeps both hues and gives
 * the dither real ends to land on.
 */
export function rampFrom({ from, to }: PictureGradient): string[] {
  return [mix(to, "#000000", 0.6), to, from, mix(from, "#ffffff", 0.65)];
}
