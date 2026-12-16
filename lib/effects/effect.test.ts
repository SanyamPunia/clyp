import { describe, expect, it } from "vitest";

import { EFFECTS, getEffect, isEffectId } from "@/lib/effects";
import { CHARACTER_SETS, glyphIndex, rampOf } from "@/lib/effects/ascii";
import { bayer, ditherIndex } from "@/lib/effects/dither";
import {
  applies,
  sanitizeParams,
  unitFor,
} from "@/lib/effects/effect";

describe("the registry", () => {
  it("holds the four effects of the first release, each once", () => {
    expect(EFFECTS.map((e) => e.id)).toEqual(["dither", "halftone", "ascii", "knit"]);
    expect(isEffectId("knit")).toBe(true);
    expect(isEffectId("paper")).toBe(false);
    expect(getEffect("nope")).toBeUndefined();
  });

  it("gives every control a default, and every default a control", () => {
    for (const effect of EFFECTS) {
      const keys = effect.controls.map((c) => c.key).sort();
      expect(Object.keys(effect.defaults).sort()).toEqual(keys);
    }
  });

  it("keeps every slider's default inside its range and on its step", () => {
    for (const effect of EFFECTS) {
      for (const control of effect.controls) {
        if (control.kind !== "slider") continue;
        const value = effect.defaults[control.key] as number;
        expect(control.min).toBeLessThan(control.max);
        expect(value).toBeGreaterThanOrEqual(control.min);
        expect(value).toBeLessThanOrEqual(control.max);
        expect(Number.isInteger((value - control.min) / control.step)).toBe(true);
      }
    }
  });

  it("keeps every choice's default among its options", () => {
    for (const effect of EFFECTS) {
      for (const control of effect.controls) {
        if (control.kind !== "choice") continue;
        expect(control.options.map((o) => o.value)).toContain(
          effect.defaults[control.key],
        );
      }
    }
  });

  it("sets a uniform for every param a shader reads, from the defaults", () => {
    for (const effect of EFFECTS) {
      const uniforms = effect.uniforms(effect.defaults);
      for (const name of Object.keys(uniforms)) {
        expect(effect.fragment).toContain(`uniform float ${name}`);
      }
    }
  });
});

describe("sanitizeParams", () => {
  const dither = getEffect("dither")!;

  it("clamps a number into its range and onto its step", () => {
    expect(sanitizeParams(dither, { pixelSize: 500 }).pixelSize).toBe(24);
    expect(sanitizeParams(dither, { pixelSize: -3 }).pixelSize).toBe(1);
    expect(sanitizeParams(dither, { pixelSize: 6.6 }).pixelSize).toBe(7);
  });

  it("falls back to the default for a value of the wrong kind", () => {
    const out = sanitizeParams(dither, {
      pixelSize: "big",
      matrix: "16",
      contrast: Number.NaN,
    });
    expect(out).toEqual(dither.defaults);
  });

  it("drops anything the effect does not declare", () => {
    const out = sanitizeParams(dither, { pixelSize: 4, evil: "<script>" });
    expect(out).not.toHaveProperty("evil");
    expect(out.pixelSize).toBe(4);
  });

  it("reads garbage as the defaults rather than throwing", () => {
    for (const raw of [null, undefined, 7, "x", []]) {
      expect(sanitizeParams(dither, raw)).toEqual(dither.defaults);
    }
  });

  it("cuts custom text to its length", () => {
    const ascii = getEffect("ascii")!;
    const out = sanitizeParams(ascii, { custom: "x".repeat(500) });
    expect((out.custom as string).length).toBe(64);
  });
});

describe("applies", () => {
  it("offers the custom text only while the custom set is chosen", () => {
    const ascii = getEffect("ascii")!;
    const text = ascii.controls.find((c) => c.key === "custom")!;
    expect(applies(text, { ...ascii.defaults })).toBe(false);
    expect(applies(text, { ...ascii.defaults, charset: "custom" })).toBe(true);
  });
});

describe("unitFor", () => {
  it("makes a reference unit a thousandth of the longer edge", () => {
    expect(unitFor(1000, 600)).toBe(1);
    expect(unitFor(1080, 1920)).toBeCloseTo(1.92);
  });

  it("scales with the output, so a 2x export draws the same picture", () => {
    expect(unitFor(2400, 1600)).toBe(2 * unitFor(1200, 800));
  });
});

describe("bayer", () => {
  it("is the classic 2x2 and 4x4 matrix", () => {
    const ranks = (m: number[]) => m.map((t) => Math.round(t * m.length - 0.5));
    expect(ranks(bayer(2))).toEqual([0, 2, 3, 1]);
    expect(ranks(bayer(4))).toEqual([
      0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5,
    ]);
  });

  it("uses every rank once, so its thresholds average a half", () => {
    for (const size of [4, 8] as const) {
      const m = bayer(size);
      const ranks = m.map((t) => Math.round(t * m.length - 0.5)).sort((a, b) => a - b);
      expect(ranks).toEqual([...Array(size * size).keys()]);
      expect(m.reduce((a, b) => a + b, 0) / m.length).toBeCloseTo(0.5);
      expect(Math.min(...m)).toBeGreaterThan(0);
      expect(Math.max(...m)).toBeLessThan(1);
    }
  });
});

describe("ditherIndex", () => {
  it("leaves a tone that lands on a step there, at every threshold", () => {
    for (const t of bayer(4)) {
      expect(ditherIndex(0, t, 4)).toBe(0);
      expect(ditherIndex(1 / 3, t, 4)).toBe(1);
      expect(ditherIndex(1, t, 4)).toBe(3);
    }
  });

  it("splits a tone halfway between two steps across half the cells", () => {
    const up = bayer(4).filter((t) => ditherIndex(0.5, t, 2) === 1).length;
    expect(up).toBe(8);
  });
});

describe("the ASCII ramp", () => {
  it("maps dark to the sparse end and light to the dense one", () => {
    expect(glyphIndex(0, 10)).toBe(0);
    expect(glyphIndex(0.999, 10)).toBe(9);
    expect(glyphIndex(1, 10)).toBe(9);
    expect(glyphIndex(0.5, 10)).toBe(5);
  });

  it("gives each glyph an equal share of the tones", () => {
    const counts = new Array(5).fill(0);
    for (let n = 0; n < 1000; n++) counts[glyphIndex(n / 1000, 5)]++;
    expect(counts).toEqual([200, 200, 200, 200, 200]);
  });

  it("reads a set by name, and a custom one by its characters", () => {
    expect(rampOf("blocks", "")).toEqual(Array.from(CHARACTER_SETS.blocks));
    expect(rampOf("custom", " ab")).toEqual([" ", "a", "b"]);
  });

  it("falls back to the standard ramp rather than drawing nothing", () => {
    const standard = Array.from(CHARACTER_SETS.standard);
    expect(rampOf("custom", "")).toEqual(standard);
    expect(rampOf("missing", "")).toEqual(standard);
  });

  it("counts a character outside the basic plane as one glyph", () => {
    expect(rampOf("custom", "░▒")).toHaveLength(2);
  });
});
