"use client";

import { useEffect, useState } from "react";

/** The longest edge a thumbnail's source is drawn at. */
const SNAPSHOT_EDGE = 320;
/** How often a playing video's snapshot is taken again, in milliseconds. */
const VIDEO_INTERVAL = 250;

export interface Snapshot {
  canvas: HTMLCanvasElement;
  /** Bumped on every new frame, which is what a thumbnail redraws on. */
  version: number;
}

/**
 * A small copy of the picture, for the effect picker's thumbnails.
 *
 * Uploading the full picture once per thumbnail would be four uploads of a
 * possibly enormous texture for four images 150px wide. A playing video is
 * taken again four times a second rather than every frame: a thumbnail is
 * for choosing by, and sixty redraws a second of four effects is the cost of
 * a second live canvas for nothing.
 */
export function useSnapshot(
  still: CanvasImageSource | null,
  video: HTMLVideoElement | null,
  width: number,
  height: number,
): Snapshot | null {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    const source = still ?? video;
    if (!source || !width || !height) return;

    const k = Math.min(1, SNAPSHOT_EDGE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * k));
    canvas.height = Math.max(1, Math.round(height * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let version = 0;
    const take = () => {
      if (video && video.readyState < 2) return;
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      version += 1;
      setSnapshot({ canvas, version });
    };

    take();
    if (!video) return;

    const timer = window.setInterval(() => {
      if (!video.paused) take();
    }, VIDEO_INTERVAL);
    video.addEventListener("loadeddata", take);
    video.addEventListener("seeked", take);
    return () => {
      window.clearInterval(timer);
      video.removeEventListener("loadeddata", take);
      video.removeEventListener("seeked", take);
    };
  }, [still, video, width, height]);

  return snapshot;
}
