import { describe, expect, it } from "vitest";

import { getEffect } from "@/lib/effects";
import { decodeLink, encodeLink } from "@/lib/studio-link";
import {
  DEFAULT_SETTINGS,
  type StudioSettings,
  sanitizeSettings,
} from "@/lib/studio-settings";

const custom: StudioSettings = {
  ...DEFAULT_SETTINGS,
  effect: "ascii",
  params: {
    ...DEFAULT_SETTINGS.params,
    ascii: {
      ...DEFAULT_SETTINGS.params.ascii,
      cellSize: 22,
      charset: "custom",
      custom: " ░▒▓█",
      invert: true,
    },
  },
  palette: ["#0b1026", "#e8ecff", "#ff5e7e"],
  output: { scale: 2, fps: 30 },
};

const encode = (payload: unknown) => {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `#s=${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
};

describe("a share link", () => {
  it("round-trips the active effect, its params, the palette and the output", () => {
    const back = decodeLink(encodeLink(custom));
    expect(back?.effect).toBe("ascii");
    expect(back?.params.ascii).toEqual(custom.params.ascii);
    expect(back?.palette).toEqual(custom.palette);
    expect(back?.output).toEqual({ scale: 2, fps: 30 });
  });

  it("carries only the active effect's params, and the rest read as defaults", () => {
    const back = decodeLink(encodeLink(custom));
    expect(back?.params.dither).toEqual(getEffect("dither")!.defaults);
  });

  it("is URL safe", () => {
    expect(encodeLink(custom)).toMatch(/^#s=[A-Za-z0-9_-]+$/);
  });

  it("answers null for a hash with no settings in it", () => {
    expect(decodeLink("")).toBeNull();
    expect(decodeLink("#")).toBeNull();
    expect(decodeLink("#section=2")).toBeNull();
  });

  it("answers null for a payload that is not readable, never throwing", () => {
    expect(decodeLink("#s=%%%")).toBeNull();
    expect(decodeLink("#s=bm90IGpzb24")).toBeNull();
    expect(decodeLink(encode("a string"))).toBeNull();
  });

  it("reads an unknown effect as the default one", () => {
    const back = decodeLink(encode({ v: 1, e: "paper", p: {}, c: [], o: {} }));
    expect(back).toEqual(DEFAULT_SETTINGS);
  });

  it("clamps every value back into its range", () => {
    const back = decodeLink(
      encode({
        v: 1,
        e: "dither",
        p: { pixelSize: 9999, contrast: -40, matrix: "3", extra: 1 },
        c: ["#000000", "nope", "#ffffff"],
        o: { scale: 7, fps: 24 },
      }),
    );
    expect(back?.params.dither).toEqual({
      pixelSize: 24,
      matrix: "4",
      contrast: 0,
      brightness: 0,
    });
    expect(back?.palette).toEqual(["#000000", "#ffffff"]);
    expect(back?.output).toEqual(DEFAULT_SETTINGS.output);
  });

  it("reads a link from a later build with fields this one lacks", () => {
    const back = decodeLink(
      encode({ v: 9, e: "knit", p: { stitchSize: 30, yarn: "wool" }, c: null, layers: [] }),
    );
    expect(back?.effect).toBe("knit");
    expect(back?.params.knit.stitchSize).toBe(30);
    expect(back?.params.knit).not.toHaveProperty("yarn");
    expect(back?.palette).toEqual(DEFAULT_SETTINGS.palette);
  });
});

describe("sanitizeSettings", () => {
  it("leaves good settings as they are", () => {
    expect(sanitizeSettings(custom)).toEqual(custom);
  });

  it("reads anything else as the defaults", () => {
    for (const raw of [null, 3, "x", [], { effect: 5, params: "x", output: [] }]) {
      expect(sanitizeSettings(raw)).toEqual(DEFAULT_SETTINGS);
    }
  });
});
