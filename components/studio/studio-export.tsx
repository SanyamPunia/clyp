"use client";

import { useEffect, useState } from "react";
import { DownloadIcon, FileImageIcon, FileVideoIcon, Loader2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dimensions } from "@/components/ui/dimensions";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldLabel } from "@/components/ui/field-label";
import { Input } from "@/components/ui/input";
import { SegmentedGroup, SegmentedOption } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { formatDuration } from "@/lib/media";
import { SCALE_OPTIONS, type StudioFps, type StudioScale } from "@/lib/studio-settings";
import { FPS_OPTIONS, canEncodeSize } from "@/lib/video-export";

export interface StudioExportOptions {
  format: "png" | "mp4";
  filename: string;
  audio: boolean;
}

/**
 * The studio's download dialog, in the editor's export dialog's shape: a
 * label then its control on every row, dimensions on the Scale row that
 * produces them, and the format in the footer beside the button that writes
 * it.
 *
 * There is no size estimate. The editor's estimates were fitted to measured
 * exports, and an effect's output compresses nothing like a styled
 * screenshot does: a dither is noise to an encoder. One goes here once real
 * exports have been measured.
 */
export function StudioExport({
  open,
  onOpenChange,
  onExport,
  onCancel,
  pending,
  progress,
  size,
  scale,
  onScaleChange,
  fps,
  onFpsChange,
  video,
  defaultName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExport: (options: StudioExportOptions) => void;
  onCancel: () => void;
  pending: boolean;
  /** 0 to 1 while a clip encodes, null otherwise. */
  progress: number | null;
  /** The picture's own size. */
  size: { width: number; height: number };
  scale: StudioScale;
  onScaleChange: (scale: StudioScale) => void;
  fps: StudioFps;
  onFpsChange: (fps: StudioFps) => void;
  /** Present when the source is a clip. */
  video: { duration: number; hasAudio: boolean; canEncode: boolean } | null;
  defaultName: string;
}) {
  const [format, setFormat] = useState<"png" | "mp4">("mp4");
  const [filename, setFilename] = useState("");
  const [audio, setAudio] = useState(true);
  // Per scale, once the encoder has answered, beside the size it was asked
  // about, so reopening on another clip never shows the last one's answers.
  const [encodable, setEncodable] = useState<{
    at: string;
    answers: Partial<Record<StudioScale, boolean>>;
  } | null>(null);

  const isVideo = video !== null && video.canEncode && format === "mp4";
  const probedAt = `${size.width}x${size.height}`;

  useEffect(() => {
    if (!open || !isVideo || !size.width) return;
    let live = true;
    void Promise.all(
      SCALE_OPTIONS.map(
        async (s) =>
          [s, await canEncodeSize(size.width * s, size.height * s)] as const,
      ),
    ).then((pairs) => {
      if (live) setEncodable({ at: probedAt, answers: Object.fromEntries(pairs) });
    });
    return () => {
      live = false;
    };
  }, [open, isVideo, size.width, size.height, probedAt]);

  const answers = encodable?.at === probedAt ? encodable.answers : {};
  const refused = (s: StudioScale) => isVideo && answers[s] === false;
  const output = { width: size.width * scale, height: size.height * scale };
  const extension = isVideo ? "mp4" : "png";

  return (
    <Dialog
      open={open}
      // Blocked while an export runs, so the dialog cannot close out from
      // under a render that is still writing frames.
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <DownloadIcon className="size-4" aria-hidden="true" />
            {isVideo ? "Download clip" : video ? "Download frame" : "Download image"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {isVideo
              ? "Export the clip with the effect as an MP4."
              : "Export the picture with the effect as a PNG."}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-4 pb-4">
          {video && (
            <div className="flex flex-col gap-2">
              <FieldLabel>Format</FieldLabel>
              <SegmentedGroup
                value={format}
                onValueChange={(value) => setFormat(value as "png" | "mp4")}
                className="grid-cols-2"
              >
                <SegmentedOption
                  id="studio-format-mp4"
                  value="mp4"
                  selected={isVideo}
                  disabled={pending || !video.canEncode}
                  className="flex-col gap-0.5 py-2"
                >
                  <span className="text-sm font-medium">Clip</span>
                  <span className="text-xs text-muted-foreground">MP4</span>
                </SegmentedOption>
                <SegmentedOption
                  id="studio-format-png"
                  value="png"
                  selected={!isVideo}
                  disabled={pending}
                  className="flex-col gap-0.5 py-2"
                >
                  <span className="text-sm font-medium">This frame</span>
                  <span className="text-xs text-muted-foreground">PNG</span>
                </SegmentedOption>
              </SegmentedGroup>
              {!video.canEncode && (
                <p className="text-xs text-muted-foreground">
                  This browser has no video encoder, so a clip can only be saved as a frame.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <FieldLabel>Scale</FieldLabel>
              <Dimensions
                width={output.width}
                height={output.height}
                className="text-[13px] text-muted-foreground"
              />
            </div>
            <SegmentedGroup
              value={String(scale)}
              onValueChange={(value) => onScaleChange(Number(value) as StudioScale)}
              className="grid-cols-2"
            >
              {SCALE_OPTIONS.map((s) => (
                <SegmentedOption
                  key={s}
                  id={`studio-scale-${s}`}
                  value={String(s)}
                  selected={scale === s}
                  disabled={pending || refused(s)}
                  className="flex-col gap-0.5 py-2"
                >
                  <span className="text-sm font-medium">{s}x</span>
                  <span className="text-xs text-muted-foreground">
                    {refused(s) ? "Too large" : s === 1 ? "Picture size" : "Twice the size"}
                  </span>
                </SegmentedOption>
              ))}
            </SegmentedGroup>
            {isVideo && refused(scale) && (
              <p className="text-xs text-muted-foreground">
                {scale}x is more than this browser can encode. Pick a smaller scale.
              </p>
            )}
          </div>

          {isVideo && video && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <FieldLabel>Frame rate</FieldLabel>
                <span className="text-[13px] tabular-nums text-muted-foreground">
                  {formatDuration(video.duration)}
                </span>
              </div>
              <SegmentedGroup
                value={String(fps)}
                onValueChange={(value) => onFpsChange(Number(value) as StudioFps)}
                className="grid-cols-2"
              >
                {FPS_OPTIONS.map((rate) => (
                  <SegmentedOption
                    key={rate}
                    id={`studio-fps-${rate}`}
                    value={String(rate)}
                    selected={fps === rate}
                    disabled={pending}
                    className="h-8"
                  >
                    {rate} fps
                  </SegmentedOption>
                ))}
              </SegmentedGroup>
            </div>
          )}

          {isVideo && video?.hasAudio && (
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="studio-audio" className="cursor-pointer">
                The clip&apos;s own sound
              </FieldLabel>
              <Switch
                id="studio-audio"
                checked={audio}
                onCheckedChange={setAudio}
                disabled={pending}
              />
            </div>
          )}

          <div className="flex flex-col gap-2">
            <FieldLabel htmlFor="studio-filename">Filename</FieldLabel>
            <Input
              id="studio-filename"
              value={filename}
              onChange={(event) => setFilename(event.target.value)}
              className="text-xs placeholder:text-xs"
              placeholder={`${defaultName}.${extension}`}
              spellCheck={false}
              disabled={pending}
            />
          </div>

          {pending && progress !== null && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                <span>{progress === 0 ? "Preparing" : "Encoding"}</span>
                {progress > 0 && (
                  <span className="tabular-nums">{Math.round(progress * 100)}%</span>
                )}
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-track">
                <div
                  className="h-full rounded-full bg-foreground transition-[width] duration-200"
                  style={{ width: `${Math.max(progress * 100, 2)}%` }}
                />
              </div>
            </div>
          )}
        </DialogBody>

        <DialogFooter>
          <p className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-muted-foreground sm:mr-auto">
            {isVideo ? (
              <FileVideoIcon className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <FileImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="font-medium text-foreground">{isVideo ? "MP4" : "PNG"}</span>
          </p>
          <Button
            variant="secondary"
            size="lg"
            onClick={() => (pending ? onCancel() : onOpenChange(false))}
            disabled={pending && !isVideo}
          >
            Cancel
          </Button>
          <Button
            size="lg"
            onClick={() => onExport({ format: isVideo ? "mp4" : "png", filename, audio })}
            disabled={pending || refused(scale)}
          >
            {pending && <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />}
            {pending ? "Rendering" : "Download"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
