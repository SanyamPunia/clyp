/**
 * The studio's exports, the main-thread half.
 *
 * A still is one draw on a renderer of its own at the export's size, so the
 * live canvas, which draws at screen size, is never resized under the reader.
 * A clip is handed to a worker, the way clyp's exports are.
 */

import type { EffectRenderReply, EffectRenderRequest } from "@/lib/effect-render";
import { type EffectSettings, createEffectRenderer } from "@/lib/effect-renderer";

/**
 * The effect over a source, as a PNG at an exact size. `source` is whatever
 * the live canvas draws from: the picture, or the video element at its
 * current frame.
 */
export async function renderStill(
  source: TexImageSource,
  sourceSize: { width: number; height: number },
  settings: EffectSettings,
  size: { width: number; height: number },
): Promise<Blob> {
  const canvas = new OffscreenCanvas(1, 1);
  const renderer = createEffectRenderer(canvas);
  if (!renderer) throw new Error("This browser cannot draw the effect");
  try {
    renderer.setSource(source, sourceSize.width, sourceSize.height);
    renderer.draw(settings, 0, size.width, size.height);
    return await canvas.convertToBlob({ type: "image/png" });
  } finally {
    renderer.dispose();
  }
}

/**
 * The effect over a whole clip, as an MP4. Terminating the worker is the
 * cancel: it releases the encoder and every decoded frame in one step.
 */
export function exportEffectClip(
  request: EffectRenderRequest,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./effect-render.worker.ts", import.meta.url), {
      type: "module",
    });

    const finish = () => {
      worker.terminate();
      signal?.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      finish();
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal?.aborted) return cancel();
    signal?.addEventListener("abort", cancel);

    worker.onmessage = (event: MessageEvent<EffectRenderReply>) => {
      const reply = event.data;
      if (reply.type === "progress") {
        onProgress?.(reply.fraction);
      } else if (reply.type === "done") {
        finish();
        resolve(new Blob([reply.buffer], { type: "video/mp4" }));
      } else {
        finish();
        reject(new Error(reply.message));
      }
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || "The encoder could not start"));
    };

    worker.postMessage(request);
  });
}
