import { describe, expect, it } from "vitest";

import {
  MAX_PALETTE,
  MIN_PALETTE,
  PALETTES,
  luminance,
  packPalette,
  rampFrom,
  sanitizePalette,
} from "@/lib/effects/palettes";

const HEX = /^#[0-9a-f]{6}$/;

describe("the presets", () => {
  it("are each two to eight six-digit hexes, dark to light", () => {
    for (const preset of PALETTES) {
      expect(preset.colors.length).toBeGreaterThanOrEqual(MIN_PALETTE);
      expect(preset.colors.length).toBeLessThanOrEqual(MAX_PALETTE);
      for (const color of preset.colors) expect(color).toMatch(HEX);
      const lums = preset.colors.map(luminance);
      expect([...lums].sort((a, b) => a - b)).toEqual(lums);
    }
  });

  it("have distinct ids and labels", () => {
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length);
    expect(new Set(PALETTES.map((p) => p.label)).size).toBe(PALETTES.length);
  });
});

describe("packPalette", () => {
  it("sorts dark to light whatever order the colours came in", () => {
    const { data, count } = packPalette(["#ffffff", "#000000", "#808080"]);
    expect(count).toBe(3);
    expect(Array.from(data.slice(0, 9)).map((v) => Math.round(v * 255))).toEqual([
      0, 0, 0, 128, 128, 128, 255, 255, 255,
    ]);
  });

  it("fills the whole uniform array, zeros past the last colour", () => {
    const { data } = packPalette(["#ff0000", "#00ff00"]);
    expect(data).toHaveLength(MAX_PALETTE * 3);
    expect(Array.from(data.slice(6))).toEqual(new Array(MAX_PALETTE * 3 - 6).fill(0));
  });

  it("never packs more than the shader holds", () => {
    const many = Array.from({ length: 12 }, (_, n) => `#${String(n).padStart(2, "0")}0000`);
    expect(packPalette(many).count).toBe(MAX_PALETTE);
  });
});

describe("sanitizePalette", () => {
  it("keeps valid hexes, lowercased", () => {
    expect(sanitizePalette(["#ABCDEF", "#000000"])).toEqual(["#abcdef", "#000000"]);
  });

  it("drops what is not a six-digit hex", () => {
    expect(sanitizePalette(["#fff", "red", 4, "#000000", "#ffffff"])).toEqual([
      "#000000",
      "#ffffff",
    ]);
  });

  it("answers null for fewer than two, so the caller uses its default", () => {
    expect(sanitizePalette(["#000000"])).toBeNull();
    expect(sanitizePalette("#000000")).toBeNull();
    expect(sanitizePalette(null)).toBeNull();
  });

  it("caps the length", () => {
    const many = new Array(20).fill("#123456");
    expect(sanitizePalette(many)).toHaveLength(MAX_PALETTE);
  });
});

describe("rampFrom", () => {
  it("runs dark to light through the picture's two colours", () => {
    const ramp = rampFrom({ from: "#7aa7e0", to: "#3a2a7a" });
    expect(ramp).toHaveLength(4);
    expect(ramp[1]).toBe("#3a2a7a");
    expect(ramp[2]).toBe("#7aa7e0");
    for (const color of ramp) expect(color).toMatch(HEX);
    const lums = ramp.map(luminance);
    expect([...lums].sort((a, b) => a - b)).toEqual(lums);
  });
});
