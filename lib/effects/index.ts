/**
 * The effect registry. The studio's picker, its controls, the renderer, the
 * share link and the stored settings all find an effect here by its id, so an
 * effect added to this list is an effect everywhere.
 */

import { ascii } from "@/lib/effects/ascii";
import { dither } from "@/lib/effects/dither";
import type { Effect } from "@/lib/effects/effect";
import { halftone } from "@/lib/effects/halftone";
import { knit } from "@/lib/effects/knit";

export const EFFECTS = [dither, halftone, ascii, knit] as const satisfies readonly Effect[];

export type EffectId = (typeof EFFECTS)[number]["id"];

export const DEFAULT_EFFECT: EffectId = "dither";

export function getEffect(id: string): Effect | undefined {
  return EFFECTS.find((effect) => effect.id === id);
}

export function isEffectId(id: unknown): id is EffectId {
  return typeof id === "string" && getEffect(id) !== undefined;
}
