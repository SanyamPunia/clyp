/**
 * ASCII: a grid of character cells, each cell's tone picking a glyph from a
 * ramp that runs from sparse to dense.
 *
 * The glyphs are drawn once into an atlas texture by the renderer, through a
 * 2D canvas, and the shader samples the atlas. A cell is taller than it is
 * wide, the shape of a monospace character.
 */

import { type Effect, PRELUDE, bool, f, num, str } from "@/lib/effects/effect";

/** A cell's width over its height, about a monospace glyph's own. */
export const GLYPH_ASPECT = 0.6;

/** Sparse to dense. The first is what the lightest cell gets, in dark mode. */
export const CHARACTER_SETS = {
  standard: " .:-=+*#%@",
  blocks: " ░▒▓█",
  binary: " 01",
  detailed:
    " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
} as const;

export const MAX_CUSTOM = 64;

/**
 * The ramp a set of params draws. A custom set with nothing typed falls back
 * to the standard one rather than drawing nothing. Repeated characters are
 * kept, since a ramp may weight a step by repeating it.
 */
export function rampOf(charset: string, custom: string): string[] {
  const chars =
    charset === "custom"
      ? Array.from(custom).slice(0, MAX_CUSTOM)
      : Array.from(CHARACTER_SETS[charset as keyof typeof CHARACTER_SETS] ?? "");
  return chars.length > 0 ? chars : Array.from(CHARACTER_SETS.standard);
}

/** Which glyph a tone in 0 to 1 picks from a ramp of `count`. The shader matches. */
export function glyphIndex(tone: number, count: number): number {
  return Math.min(Math.max(Math.floor(tone * count), 0), count - 1);
}

export const ascii: Effect = {
  id: "ascii",
  label: "ASCII",
  defaults: {
    cellSize: 14,
    charset: "standard",
    custom: "",
    invert: false,
    color: "palette",
    contrast: 100,
  },
  controls: [
    { kind: "slider", key: "cellSize", label: "Cell size", min: 6, max: 60, step: 1 },
    {
      kind: "choice",
      key: "charset",
      label: "Characters",
      options: [
        { value: "standard", label: "Standard" },
        { value: "blocks", label: "Blocks" },
        { value: "binary", label: "Binary" },
        { value: "detailed", label: "Detailed" },
        { value: "custom", label: "Custom" },
      ],
    },
    {
      kind: "text",
      key: "custom",
      label: "Custom characters, sparse to dense",
      placeholder: " .oO@",
      maxLength: MAX_CUSTOM,
      when: { key: "charset", value: "custom" },
    },
    {
      kind: "choice",
      key: "color",
      label: "Colour",
      options: [
        { value: "palette", label: "Palette" },
        { value: "source", label: "Picture" },
      ],
    },
    { kind: "slider", key: "contrast", label: "Contrast", min: 0, max: 200, step: 1, suffix: "%" },
    { kind: "toggle", key: "invert", label: "Invert" },
  ],
  glyphs(params) {
    return rampOf(str(params, "charset"), str(params, "custom"));
  },
  uniforms(params) {
    return {
      u_size: f(num(params, "cellSize")),
      u_invert: f(bool(params, "invert") ? 1 : 0),
      u_source_color: f(str(params, "color") === "source" ? 1 : 0),
      u_contrast: f(num(params, "contrast") / 100),
    };
  },
  // The background is the palette's darkest colour. In palette mode a glyph
  // takes a colour from the rest of the ramp by its tone, so a palette of two
  // is light on dark and a longer one shades the glyphs as well as sizing
  // them. In picture mode a glyph takes its cell's own colour.
  fragment: `${PRELUDE}
uniform float u_size;
uniform float u_invert;
uniform float u_source_color;
uniform float u_contrast;
uniform sampler2D u_atlas;
uniform vec2 u_atlasGrid;
uniform float u_glyphs;

void main() {
  vec2 cellSize = vec2(u_size * ${GLYPH_ASPECT}, u_size);
  vec2 p = refCoord() / cellSize;
  vec2 cell = floor(p);
  vec2 o = fract(p);

  vec3 src = sampleAt((cell + 0.5) * cellSize, cellSize.x);
  float l = tone(luma(src), u_contrast, 0.0);
  if (u_invert > 0.5) l = 1.0 - l;

  float index = min(floor(l * u_glyphs), u_glyphs - 1.0);
  vec2 g = vec2(mod(index, u_atlasGrid.x), floor(index / u_atlasGrid.x));
  float cover = texture(u_atlas, (g + o) / u_atlasGrid).r;

  vec3 ink;
  if (u_source_color > 0.5) {
    ink = src;
  } else {
    float steps = float(u_count - 1);
    ink = u_colors[int(clamp(1.0 + floor(l * steps), 1.0, steps))];
  }
  fragColor = vec4(mix(u_colors[0], ink, cover), 1.0);
}
`,
};
