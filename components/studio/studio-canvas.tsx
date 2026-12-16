"use client";

import { useEffect, useRef, useState } from "react";

import { type EffectSettings, createEffectRenderer } from "@/lib/effect-renderer";

/**
 * The longest edge the live canvas draws, in device pixels: the cap the moving
 * background's preview uses. Every size in an effect is a fraction of the
 * picture, so drawing smaller changes how sharp it is and not what it is.
 */
const MAX_EDGE = 1280;

interface StudioCanvasProps {
  /** An image or the sample. Null while the source is a video. */
  still: TexImageSource | null;
  video: HTMLVideoElement | null;
  /** The picture's own size. */
  width: number;
  height: number;
  settings: EffectSettings;
  /** Show the source as it is, for before and after. */
  comparing: boolean;
}

/**
 * The live picture: the effect drawn over the source, on a WebGL canvas of
 * its own.
 *
 * One frame loop, bound once. It runs while a video plays, re-uploading the
 * element's current frame each time, and otherwise draws once per change and
 * stops. The props reach it through a ref written in an effect, so a slider
 * drag is a draw on the next frame and never a re-render of the loop.
 */
export function StudioCanvas({
  still,
  video,
  width,
  height,
  settings,
  comparing,
}: StudioCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const latest = useRef({ still, video, width, height, settings, comparing });
  const kick = useRef<(fresh?: boolean) => void>(() => {});

  // The largest box of the picture's shape the stage holds.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !width || !height) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      const k = Math.min(w / width, h / height);
      setBox({
        width: Math.max(1, Math.floor(width * k)),
        height: Math.max(1, Math.floor(height * k)),
      });
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [width, height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createEffectRenderer(canvas);
    if (!renderer) {
      void Promise.resolve().then(() => setFailed(true));
      return;
    }

    let frame = 0;
    let uploaded: TexImageSource | null = null;
    let lastTime = -1;
    let dirty = true;

    const draw = () => {
      frame = 0;
      const { still: s, video: v, settings: e, comparing: c } = latest.current;
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const k = Math.min(dpr, MAX_EDGE / Math.max(rect.width, rect.height, 1));
      const w = Math.max(1, Math.round(rect.width * k));
      const h = Math.max(1, Math.round(rect.height * k));

      if (v) {
        // A frame is uploaded only when the element has moved on, so a paused
        // clip with a slider being dragged redraws without a re-upload.
        if (v.readyState >= 2 && (v.currentTime !== lastTime || uploaded !== v)) {
          renderer.setSource(v, v.videoWidth, v.videoHeight);
          uploaded = v;
          lastTime = v.currentTime;
          dirty = true;
        }
      } else if (s && uploaded !== s) {
        renderer.setSource(s, latest.current.width, latest.current.height);
        uploaded = s;
        dirty = true;
      }

      if (dirty && uploaded) {
        if (c) renderer.drawOriginal(w, h);
        else renderer.draw(e, 0, w, h);
        dirty = false;
      }

      if (v && !v.paused) frame = requestAnimationFrame(draw);
    };

    kick.current = (fresh = true) => {
      if (fresh) dirty = true;
      if (!frame) frame = requestAnimationFrame(draw);
    };
    kick.current();

    return () => {
      cancelAnimationFrame(frame);
      renderer.dispose();
    };
  }, []);

  // Mirrored for the loop, which is bound once. Written in an effect, never
  // during render.
  useEffect(() => {
    latest.current = { still, video, width, height, settings, comparing };
    kick.current();
  }, [still, video, width, height, settings, comparing, box]);

  // A video restarts the loop when it plays, and draws its new frame when a
  // seek lands while paused.
  useEffect(() => {
    if (!video) return;
    const go = () => kick.current();
    video.addEventListener("play", go);
    video.addEventListener("seeked", go);
    video.addEventListener("loadeddata", go);
    return () => {
      video.removeEventListener("play", go);
      video.removeEventListener("seeked", go);
      video.removeEventListener("loadeddata", go);
    };
  }, [video]);

  return (
    <div ref={stageRef} className="grid size-full min-h-0 place-items-center">
      {failed ? (
        <p className="max-w-xs text-center text-[13px] text-muted-foreground">
          This browser cannot run WebGL2, which every effect is drawn with.
        </p>
      ) : (
        <canvas
          ref={canvasRef}
          aria-label="The picture with the effect applied"
          role="img"
          data-studio-canvas=""
          className="rounded-md"
          style={{ width: box.width, height: box.height }}
        />
      )}
    </div>
  );
}
