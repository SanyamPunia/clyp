"use client";

import { useEffect, useRef } from "react";

import type { Snapshot } from "@/components/studio/use-snapshot";
import { SegmentedGroup, SegmentedOption } from "@/components/ui/segmented";
import { sharedEffectRenderer } from "@/lib/effect-renderer";
import { EFFECTS, type EffectId } from "@/lib/effects";
import type { StudioSettings } from "@/lib/studio-settings";

/**
 * The effects as live thumbnails of the reader's own picture, each with its
 * own params and the current palette, so the choice is made by looking.
 *
 * A radiogroup through `SegmentedGroup`, the house control for one of a few:
 * one tab stop, the arrows inside it.
 */
export function EffectPicker({
  snapshot,
  settings,
  onPick,
  disabled,
}: {
  snapshot: Snapshot | null;
  settings: StudioSettings;
  onPick: (id: EffectId) => void;
  disabled?: boolean;
}) {
  return (
    <SegmentedGroup
      value={settings.effect}
      onValueChange={(value) => onPick(value as EffectId)}
      className="grid-cols-2"
    >
      {EFFECTS.map((effect) => (
        <SegmentedOption
          key={effect.id}
          id={`effect-${effect.id}`}
          value={effect.id}
          selected={settings.effect === effect.id}
          disabled={disabled}
          className="flex-col items-stretch gap-1.5 p-1.5"
        >
          <span className="relative block aspect-[4/3] overflow-hidden rounded-sm bg-canvas">
            <Thumbnail
              snapshot={snapshot}
              id={effect.id}
              settings={settings}
            />
          </span>
          <span className="px-0.5 text-left">{effect.label}</span>
        </SegmentedOption>
      ))}
    </SegmentedGroup>
  );
}

/**
 * How much closer than the whole picture a thumbnail looks. At 150px the
 * whole picture puts a halftone's dots and an ASCII cell under a pixel each,
 * and every effect reads as the same grey. The middle of the picture at this
 * scale shows the texture, which is what a reader is choosing between.
 */
const THUMB_ZOOM = 2.5;

/**
 * One effect drawn over the snapshot through the shared renderer, then the
 * middle of it copied onto this canvas. The effect is drawn at the picture's
 * own shape and cropped after, since an effect drawn straight into a box of
 * another shape would stretch the picture.
 */
function Thumbnail({
  snapshot,
  id,
  settings,
}: {
  snapshot: Snapshot | null;
  id: EffectId;
  settings: StudioSettings;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const params = settings.params[id];
  const { palette } = settings;
  const version = snapshot?.version;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const renderer = sharedEffectRenderer();
    if (!canvas || !ctx || !renderer || !snapshot) return;

    const dpr = window.devicePixelRatio || 1;
    const tw = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const th = Math.max(1, Math.round(canvas.clientHeight * dpr));
    canvas.width = tw;
    canvas.height = th;

    const { width: sw, height: sh } = snapshot.canvas;
    const k = Math.max(tw / sw, th / sh) * THUMB_ZOOM;
    const w = Math.round(sw * k);
    const h = Math.round(sh * k);

    renderer.setSource(snapshot.canvas, sw, sh);
    renderer.draw({ effect: id, params, palette }, 0, w, h);
    ctx.drawImage(renderer.canvas, (w - tw) / 2, (h - th) / 2, tw, th, 0, 0, tw, th);
    // `version` is the dependency that says a new frame is in the snapshot,
    // whose canvas is the same object every time.
  }, [snapshot, version, id, params, palette]);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 size-full" />;
}
