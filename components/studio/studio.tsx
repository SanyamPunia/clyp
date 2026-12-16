"use client";

import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowBigUpIcon,
  CommandIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  LinkIcon,
  PauseIcon,
  PlayIcon,
  Redo2Icon,
  Undo2Icon,
  UploadIcon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";
import { toast } from "sonner";

import { DropZone, readMediaFile } from "@/components/drop-zone";
import { Section } from "@/components/style-controls";
import { EffectControls } from "@/components/studio/effect-controls";
import { EffectPicker } from "@/components/studio/effect-picker";
import { PaletteBar } from "@/components/studio/palette-bar";
import { PaletteEditor } from "@/components/studio/palette-editor";
import { StudioCanvas } from "@/components/studio/studio-canvas";
import { type StudioExportOptions, StudioExport } from "@/components/studio/studio-export";
import { useSnapshot } from "@/components/studio/use-snapshot";
import { useStudioSettings } from "@/components/studio/use-studio-settings";
import { Button } from "@/components/ui/button";
import { Dimensions } from "@/components/ui/dimensions";
import { ScrollFade } from "@/components/ui/scroll-fade";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { downloadBlob, filenameFor } from "@/lib/download";
import { exportEffectClip, renderStill } from "@/lib/effect-export";
import type { EffectSettings } from "@/lib/effect-renderer";
import { type EffectId, getEffect } from "@/lib/effects";
import type { ParamValue } from "@/lib/effects/effect";
import { rampFrom } from "@/lib/effects/palettes";
import { ACCEPT, type LoadedMedia, formatDuration, kindOf } from "@/lib/media";
import { paletteFrom } from "@/lib/palette";
import { shaderSupported } from "@/lib/shader";
import { encodeLink } from "@/lib/studio-link";
import { paintSample } from "@/lib/studio-sample";
import { canExportVideo } from "@/lib/video-export";
import { cn } from "@/lib/utils";

/**
 * What the canvas draws from. A still is an image element or the painted
 * sample. A video stays an object URL over its Blob, the way the editor holds
 * one, and the element playing it is mounted here.
 */
type Picture =
  | {
      kind: "still";
      element: HTMLImageElement | HTMLCanvasElement;
      width: number;
      height: number;
      name: string;
      sample: boolean;
    }
  | {
      kind: "video";
      src: string;
      blob: Blob;
      width: number;
      height: number;
      duration: number;
      hasAudio: boolean;
      name: string;
    };

/** Fields being typed in keep their own keys. */
function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * The studio: a picture, one effect over it, and the controls for both.
 *
 * It opens live on a painted sample, so there is something to touch before
 * anything is dropped, and a share link opened without a picture shows its
 * settings on that sample.
 */
export function Studio() {
  const { settings, update, history, fromLink } = useStudioSettings();
  const [picture, setPicture] = useState<Picture | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [supported, setSupported] = useState(true);

  const effect = getEffect(settings.effect);
  const effectSettings = useMemo<EffectSettings>(
    () => ({
      effect: settings.effect,
      params: settings.params[settings.effect],
      palette: settings.palette,
    }),
    [settings],
  );

  const still = picture?.kind === "still" ? picture.element : null;
  const snapshot = useSnapshot(
    still,
    picture?.kind === "video" ? video : null,
    picture?.width ?? 0,
    picture?.height ?? 0,
  );

  // The sample, and whether this browser can draw anything at all, are both
  // client facts, read after hydration.
  useEffect(() => {
    void Promise.resolve().then(() => {
      setSupported(shaderSupported());
      const element = paintSample();
      setPicture((current) =>
        current ?? {
          kind: "still",
          element,
          width: element.width,
          height: element.height,
          name: "",
          sample: true,
        },
      );
    });
  }, []);

  // A replaced clip's object URL is released, or it holds its Blob for the
  // life of the page.
  useEffect(() => {
    if (picture?.kind !== "video") return;
    const { src } = picture;
    return () => URL.revokeObjectURL(src);
  }, [picture]);

  const load = useCallback(({ media, width, height }: LoadedMedia) => {
    if (media.kind === "video" && media.blob && media.duration) {
      setPicture({
        kind: "video",
        src: media.src,
        blob: media.blob,
        width,
        height,
        duration: media.duration,
        hasAudio: media.hasAudio ?? false,
        name: media.name ?? "",
      });
      return;
    }
    const image = new Image();
    image.src = media.src;
    image
      .decode()
      .then(() =>
        setPicture({
          kind: "still",
          element: image,
          width,
          height,
          name: media.name ?? "",
          sample: false,
        }),
      )
      .catch(() => toast.error("That image could not be read"));
  }, []);

  const setParam = useCallback(
    (key: string, value: ParamValue) =>
      update((s) => ({
        ...s,
        params: { ...s.params, [s.effect]: { ...s.params[s.effect], [key]: value } },
      })),
    [update],
  );
  const setPalette = useCallback(
    (palette: string[]) => update((s) => ({ ...s, palette })),
    [update],
  );
  const pick = useCallback(
    (id: EffectId) => update((s) => ({ ...s, effect: id })),
    [update],
  );

  /** The element a still export or the palette reads from, at its current frame. */
  const source = (): TexImageSource | null =>
    picture?.kind === "still" ? picture.element : videoRef.current;

  const fromPicture = () => {
    const element = source();
    if (!element || !picture) return;
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = Math.max(1, Math.round((64 * picture.height) / picture.width));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(element as CanvasImageSource, 0, 0, canvas.width, canvas.height);
    setPalette(rampFrom(paletteFrom(ctx.getImageData(0, 0, canvas.width, canvas.height).data)));
  };

  const copy = useCallback(async () => {
    const element = picture?.kind === "still" ? picture.element : videoRef.current;
    if (!element || !picture) return;
    try {
      const blob = await renderStill(
        element,
        { width: picture.width, height: picture.height },
        effectSettings,
        { width: picture.width, height: picture.height },
      );
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      toast.success("Copied to clipboard");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not copy");
    }
  }, [picture, effectSettings]);

  const copyLink = useCallback(async () => {
    const { origin, pathname } = window.location;
    try {
      await navigator.clipboard.writeText(origin + pathname + encodeLink(settings));
      toast.success("Link copied", {
        description: "It carries the settings. The picture stays here.",
      });
    } catch {
      toast.error("Could not copy the link");
    }
  }, [settings]);

  const handleExport = async ({ format, filename, audio }: StudioExportOptions) => {
    const element = source();
    if (!picture || !element) return;
    const { scale, fps } = settings.output;
    const size = { width: picture.width * scale, height: picture.height * scale };
    setPending(true);

    try {
      if (format === "mp4" && picture.kind === "video") {
        const controller = new AbortController();
        abort.current = controller;
        setProgress(0);
        const blob = await exportEffectClip(
          {
            source: picture.blob,
            settings: effectSettings,
            ...size,
            duration: picture.duration,
            fps,
            audio: audio && picture.hasAudio,
          },
          setProgress,
          controller.signal,
        );
        downloadBlob(blob, filenameFor(filename, "mp4", picture.name));
        toast.success("Clip downloaded");
      } else {
        const blob = await renderStill(
          element,
          { width: picture.width, height: picture.height },
          effectSettings,
          size,
        );
        downloadBlob(blob, filenameFor(filename, "png", picture.name));
        toast.success("Image downloaded");
      }
      setExportOpen(false);
    } catch (error) {
      // A cancel is not a failure, so it closes and says nothing.
      if (error instanceof DOMException && error.name === "AbortError") {
        setExportOpen(false);
      } else {
        toast.error(error instanceof Error ? error.message : "Export failed");
      }
    } finally {
      abort.current = null;
      setPending(false);
      setProgress(null);
    }
  };

  const togglePlay = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => {});
    else element.pause();
  }, []);

  const toggleMute = () => {
    const element = videoRef.current;
    if (!element) return;
    element.muted = !element.muted;
    setMuted(element.muted);
  };

  // Shortcuts, from anywhere on the page. A field being typed in keeps its
  // own keys, and a focused control keeps Space.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (typing(event.target)) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) history.redo();
        else history.undo();
      } else if (mod && key === "s") {
        event.preventDefault();
        setExportOpen(true);
      } else if (mod && event.shiftKey && key === "c") {
        event.preventDefault();
        void copy();
      } else if (!mod && key === "b" && !event.repeat) {
        setComparing(true);
      } else if (
        key === " " &&
        !mod &&
        !(event.target instanceof HTMLButtonElement) &&
        !(event.target instanceof HTMLAnchorElement)
      ) {
        if (!videoRef.current) return;
        event.preventDefault();
        togglePlay();
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "b") setComparing(false);
    };
    // A held key released while the window is away never sends its keyup.
    const blur = () => setComparing(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [history, copy, togglePlay]);

  // A picture pasted anywhere on the page replaces the current one.
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (typing(event.target)) return;
      const file = Array.from(event.clipboardData?.files ?? []).find((f) => {
        const kind = kindOf(f.type);
        return kind === "image" || kind === "video";
      });
      if (file) {
        event.preventDefault();
        readMediaFile(file, load);
      }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [load]);

  const isVideo = picture?.kind === "video";
  const defaultName = filenameFor(undefined, "png", picture?.name).replace(/\.png$/, "");

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_440px]">
      <section className="@container flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-stroke bg-panel">
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2.5 border-b border-stroke px-4 py-3 @2xl:flex-nowrap @2xl:px-5 @2xl:py-3.5">
          <div className="flex items-center gap-1.5 @max-2xl:w-full">
            <h2 className="text-sm font-medium tracking-tight text-foreground">Studio</h2>
            {picture && (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block size-1 shrink-0 rounded-full bg-stroke-strong"
                />
                {picture.kind === "still" && picture.sample ? (
                  <span className="text-[13px] text-muted-foreground">Sample</span>
                ) : (
                  <Dimensions
                    width={picture.width}
                    height={picture.height}
                    className="text-[13px] text-muted-foreground"
                  />
                )}
                {picture.kind === "video" && (
                  <>
                    <span
                      aria-hidden="true"
                      className="inline-block size-1 shrink-0 rounded-full bg-stroke-strong"
                    />
                    <span className="text-[13px] tabular-nums text-muted-foreground">
                      {formatDuration(picture.duration)}
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-0.5 rounded-full bg-track p-0.5 @max-2xl:order-2 @2xl:ml-auto">
            {isVideo && (
              <>
                <IconAction
                  label={playing ? "Pause (Space)" : "Play (Space)"}
                  onClick={togglePlay}
                >
                  {playing ? <PauseIcon className="size-4" aria-hidden="true" /> : <PlayIcon className="size-4" aria-hidden="true" />}
                </IconAction>
                <IconAction label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>
                  {muted ? <VolumeXIcon className="size-4" aria-hidden="true" /> : <Volume2Icon className="size-4" aria-hidden="true" />}
                </IconAction>
              </>
            )}
            <IconAction label="Undo (Cmd Z)" onClick={history.undo} disabled={!history.canUndo}>
              <Undo2Icon className="size-4" aria-hidden="true" />
            </IconAction>
            <IconAction
              label="Redo (Shift Cmd Z)"
              onClick={history.redo}
              disabled={!history.canRedo}
            >
              <Redo2Icon className="size-4" aria-hidden="true" />
            </IconAction>
          </div>

          <div className="flex items-center gap-2 @max-2xl:order-2 @max-2xl:ml-auto">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  aria-pressed={comparing}
                  onPointerDown={() => setComparing(true)}
                  onPointerUp={() => setComparing(false)}
                  onPointerLeave={() => setComparing(false)}
                  onPointerCancel={() => setComparing(false)}
                  disabled={!picture}
                  className={cn(comparing && "bg-accent text-foreground")}
                >
                  <EyeIcon className="size-3.5" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Original</span>
                  <kbd className="relative ml-1 hidden items-center text-muted-foreground @3xl:flex">
                    <span className="text-xs font-medium">B</span>
                  </kbd>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Hold to see the original (hold B)</TooltipContent>
            </Tooltip>

            <IconAction
              size="icon"
              label="Open a picture or a clip"
              onClick={() => fileInput.current?.click()}
            >
              <UploadIcon className="size-4" aria-hidden="true" />
            </IconAction>
            <IconAction size="icon" label="Copy a link to these settings" onClick={copyLink}>
              <LinkIcon className="size-4" aria-hidden="true" />
            </IconAction>

            <Button variant="outline" onClick={() => void copy()} disabled={!picture || !supported}>
              <CopyIcon className="size-3.5" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Copy</span>
              <kbd className="relative ml-1 hidden items-center gap-0.5 text-muted-foreground @3xl:flex">
                <ArrowBigUpIcon className="size-3" aria-hidden="true" />
                <CommandIcon className="size-3" aria-hidden="true" />
                <span className="text-xs font-medium">C</span>
                <span className="sr-only">Shift Command C</span>
              </kbd>
            </Button>
            <Button onClick={() => setExportOpen(true)} disabled={!picture || !supported}>
              <DownloadIcon className="size-3.5" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Download</span>
              <kbd className="relative ml-1 hidden items-center gap-0.5 opacity-60 @3xl:flex">
                <CommandIcon className="size-3" aria-hidden="true" />
                <span className="text-xs font-medium">S</span>
                <span className="sr-only">Command S</span>
              </kbd>
            </Button>
          </div>
        </div>

        <DropZone
          onFile={load}
          onAudio={() => toast.error("Drop an image or a video. The studio has no sound of its own.")}
          className="canvas-grid relative min-h-80 flex-1 p-6 sm:min-h-[420px] lg:min-h-0"
        >
          {picture ? (
            <StudioCanvas
              still={still}
              video={picture.kind === "video" ? video : null}
              width={picture.width}
              height={picture.height}
              settings={effectSettings}
              comparing={comparing}
            />
          ) : (
            <div className="size-full animate-pulse rounded-md bg-elevated" />
          )}

          {picture?.kind === "still" && picture.sample && (
            <div className="absolute bottom-4 left-4 flex max-w-[calc(100%-2rem)] items-center gap-3 rounded-lg border border-stroke bg-panel py-2 pr-2 pl-3 shadow-lg">
              <p className="text-[13px] text-muted-foreground">
                {fromLink ? "Shared settings on a sample." : "A sample."} Drop a picture or a clip
                anywhere here.
              </p>
              <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                <UploadIcon className="size-3.5" aria-hidden="true" />
                Choose file
              </Button>
            </div>
          )}
        </DropZone>

        <div className="shrink-0 border-t border-stroke px-3 py-2.5 @2xl:px-4">
          <PaletteBar
            palette={settings.palette}
            onChange={setPalette}
            onFromPicture={fromPicture}
            disabled={!picture}
          />
        </div>

        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) readMediaFile(file, load);
            event.target.value = "";
          }}
        />
        {/* Mounted but not shown: the canvas draws its frames. Hidden by size
            and opacity rather than `display: none`, which a browser may stop
            decoding behind. */}
        {picture?.kind === "video" && (
          <video
            ref={(element) => {
              videoRef.current = element;
              setVideo(element);
            }}
            src={picture.src}
            autoPlay
            loop
            muted
            playsInline
            aria-hidden="true"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            className="pointer-events-none absolute size-px opacity-0"
          />
        )}
      </section>

      <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-stroke bg-panel">
        <ScrollFade className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-col divide-y divide-stroke">
            {!supported && (
              <p className="px-5 py-4 text-[13px] text-muted-foreground">
                This browser cannot run WebGL2, so the effects cannot be drawn here.
              </p>
            )}
            {isVideo && !canExportVideo() && (
              <p className="px-5 py-4 text-[13px] text-muted-foreground">
                This browser has no video encoder, so a clip can be saved as a frame only.
              </p>
            )}
            <Section title="Effect" meta={effect?.label}>
              <EffectPicker
                snapshot={snapshot}
                settings={settings}
                onPick={pick}
                disabled={!supported}
              />
            </Section>
            {effect && (
              <Section title="Settings">
                <EffectControls
                  effect={effect}
                  params={settings.params[settings.effect]}
                  onChange={setParam}
                  disabled={!supported}
                />
              </Section>
            )}
            <Section title="Palette" meta={`${settings.palette.length} colours`}>
              <PaletteEditor palette={settings.palette} onChange={setPalette} />
            </Section>
          </div>
        </ScrollFade>
      </section>

      {picture && (
        <StudioExport
          open={exportOpen}
          onOpenChange={setExportOpen}
          onExport={handleExport}
          onCancel={() => abort.current?.abort()}
          pending={pending}
          progress={progress}
          size={{ width: picture.width, height: picture.height }}
          scale={settings.output.scale}
          onScaleChange={(scale) => update((s) => ({ ...s, output: { ...s.output, scale } }))}
          fps={settings.output.fps}
          onFpsChange={(fps) => update((s) => ({ ...s, output: { ...s.output, fps } }))}
          video={
            picture.kind === "video"
              ? {
                  duration: picture.duration,
                  hasAudio: picture.hasAudio,
                  canEncode: canExportVideo(),
                }
              : null
          }
          defaultName={defaultName}
        />
      )}
    </div>
  );
}

/** An icon button with its name as a tooltip, in the toolbar's recessed pill. */
function IconAction({
  label,
  onClick,
  disabled,
  size = "icon-sm",
  children,
}: {
  /** `icon-sm` inside the recessed pill, `icon` beside the other buttons. */
  size?: "icon" | "icon-sm";
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          aria-label={label}
          onClick={onClick}
          disabled={disabled}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
