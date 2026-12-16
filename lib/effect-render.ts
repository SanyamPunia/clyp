/**
 * The studio's encode, written to run inside a worker.
 *
 * Each decoded frame goes through the same `createEffectRenderer` the live
 * canvas draws with, at the output's size, and is written to an MP4. The
 * output, the decoder, the frame decimation and the clip's sound are clyp's
 * own (`lib/video-render.ts`), so there is one way a frame is decoded and one
 * way a file is written.
 *
 * Nothing here touches the document. `lib/effect-export.ts` is the
 * main-thread half.
 */

import {
  ALL_FORMATS,
  AudioSampleSource,
  BlobSource,
  Input,
  QUALITY_HIGH,
  VideoSampleSink,
  canEncodeAudio,
} from "mediabunny";

import { segmentsOf } from "@/lib/clip-pieces";
import { type EffectSettings, createEffectRenderer } from "@/lib/effect-renderer";
import { even, openOutput, refusal, streamClipAudio } from "@/lib/video-render";

export interface EffectRenderRequest {
  source: Blob;
  settings: EffectSettings;
  /** The output's size, before it is made even for H.264. */
  width: number;
  height: number;
  /** The clip's length, in seconds. */
  duration: number;
  /** The output's frame rate ceiling. */
  fps: number;
  /** Carry the clip's own sound across. */
  audio: boolean;
}

export type EffectRenderReply =
  | { type: "progress"; fraction: number }
  | { type: "done"; buffer: ArrayBuffer }
  | { type: "error"; message: string };

export async function renderEffectClip(
  { source, settings, width: w, height: h, duration, fps, audio }: EffectRenderRequest,
  onProgress?: (fraction: number) => void,
): Promise<ArrayBuffer> {
  const width = even(w);
  const height = even(h);
  const { ctx, output, frames } = openOutput(width, height);

  const renderer = createEffectRenderer(new OffscreenCanvas(1, 1));
  if (!renderer) throw new Error("This browser cannot draw the effect in an export");

  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(source) });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("That file has no video track");

  // A sample is drawn upright into this first, then uploaded. `sample.draw`
  // applies the track's rotation, which a raw frame upload would not, so a
  // phone recording comes out the way it plays.
  const upright = new OffscreenCanvas(
    Math.max(1, track.displayWidth),
    Math.max(1, track.displayHeight),
  );
  const uprightCtx = upright.getContext("2d");
  if (!uprightCtx) throw new Error("No 2D context");

  const audioTrack = audio ? await input.getPrimaryAudioTrack() : null;
  const sound =
    audioTrack && (await canEncodeAudio("aac"))
      ? new AudioSampleSource({ codec: "aac", quality: QUALITY_HIGH })
      : null;
  if (sound) output.addAudioTrack(sound);

  await output.start();

  try {
    const sink = new VideoSampleSink(track);
    const gap = 1 / fps;
    // By slot, with a dropped sample's time carried onto the next kept one,
    // for the reason `renderClip` gives: a running deadline drifts.
    let lastSlot = -1;
    let carried = 0;

    for await (const sample of sink.samples(0, duration)) {
      const at = Math.max(sample.timestamp, 0);
      const slot = Math.floor(at / gap + 1e-6);
      if (slot === lastSlot) {
        carried += sample.duration || 0;
        sample.close();
        continue;
      }

      sample.draw(uprightCtx, 0, 0, upright.width, upright.height);
      renderer.setSource(upright, upright.width, upright.height);
      renderer.draw(settings, 0, width, height);
      ctx.drawImage(renderer.canvas, 0, 0, width, height);

      const span = (sample.duration || 0) + carried;
      carried = 0;
      lastSlot = slot;
      // Awaited, which is the encoder's backpressure.
      await frames.add(at, span);
      onProgress?.(duration ? Math.min((at + span) / duration, 1) : 0);
      sample.close();
    }

    if (sound && audioTrack) {
      await streamClipAudio(
        sound,
        audioTrack,
        segmentsOf([{ id: "clip", start: 0, end: duration }]),
        duration,
      );
    }

    await output.finalize();
    onProgress?.(1);

    const { buffer } = output.target;
    if (!buffer) throw new Error("The encoder produced nothing");
    return buffer;
  } catch (error) {
    await output.cancel().catch(() => {});
    throw refusal(error, width, height);
  } finally {
    renderer.dispose();
  }
}
