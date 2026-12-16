/**
 * The worker the studio's encode runs in. One request per worker, terminated
 * when the reply lands or the export is cancelled, the same shape as
 * `video-render.worker.ts`.
 */

import {
  type EffectRenderReply,
  type EffectRenderRequest,
  renderEffectClip,
} from "@/lib/effect-render";

// The dom lib types `self` as a window, whose `postMessage` takes an origin.
const scope = self as unknown as {
  postMessage(message: EffectRenderReply, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<EffectRenderRequest>) => void) | null;
};

scope.onmessage = async (event) => {
  try {
    const buffer = await renderEffectClip(event.data, (fraction) =>
      scope.postMessage({ type: "progress", fraction }),
    );
    scope.postMessage({ type: "done", buffer }, [buffer]);
  } catch (error) {
    scope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "Export failed",
    });
  }
};
