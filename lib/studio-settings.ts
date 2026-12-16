/**
 * The studio's whole state that is worth keeping: which effect, every
 * effect's params, the palette and the output options.
 *
 * Every effect's params are held, not only the active one's, so switching to
 * halftone and back finds the dither as it was left. The palette is shared
 * across effects, since it is the look and the effect is the technique.
 *
 * `sanitizeSettings` is the one way in from anywhere untrusted, a share link
 * or what an older build stored, and it never throws: a field it cannot read
 * falls back to its default.
 */

import { type Params, sanitizeParams } from "@/lib/effects/effect";
import { DEFAULT_EFFECT, EFFECTS, type EffectId, isEffectId } from "@/lib/effects";
import { DEFAULT_PALETTE, sanitizePalette } from "@/lib/effects/palettes";
import { FPS_OPTIONS } from "@/lib/video-export";

export const SCALE_OPTIONS = [1, 2] as const;
export type StudioScale = (typeof SCALE_OPTIONS)[number];
export type StudioFps = (typeof FPS_OPTIONS)[number];

export interface StudioSettings {
  effect: EffectId;
  params: Record<EffectId, Params>;
  palette: string[];
  output: { scale: StudioScale; fps: StudioFps };
}

function defaultParams(): Record<EffectId, Params> {
  return Object.fromEntries(
    EFFECTS.map((effect) => [effect.id, { ...effect.defaults }]),
  ) as Record<EffectId, Params>;
}

export const DEFAULT_SETTINGS: StudioSettings = {
  effect: DEFAULT_EFFECT,
  params: defaultParams(),
  palette: [...DEFAULT_PALETTE],
  output: { scale: 1, fps: 60 },
};

export function sanitizeSettings(raw: unknown): StudioSettings {
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const params =
    source.params && typeof source.params === "object"
      ? (source.params as Record<string, unknown>)
      : {};
  const output =
    source.output && typeof source.output === "object"
      ? (source.output as Record<string, unknown>)
      : {};

  return {
    effect: isEffectId(source.effect) ? source.effect : DEFAULT_EFFECT,
    params: Object.fromEntries(
      EFFECTS.map((effect) => [effect.id, sanitizeParams(effect, params[effect.id])]),
    ) as Record<EffectId, Params>,
    palette: sanitizePalette(source.palette) ?? [...DEFAULT_PALETTE],
    output: {
      scale: SCALE_OPTIONS.find((s) => s === output.scale) ?? DEFAULT_SETTINGS.output.scale,
      fps: FPS_OPTIONS.find((s) => s === output.fps) ?? DEFAULT_SETTINGS.output.fps,
    },
  };
}
