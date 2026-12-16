/**
 * Ordered dither: each cell's tone stepped onto the palette, with a Bayer
 * threshold deciding which way a tone between two steps falls.
 */

import { type Effect, PRELUDE, f, num, str } from "@/lib/effects/effect";

/**
 * The Bayer threshold matrix of a size, as thresholds in 0 to 1 read row by
 * row. Built by the recursive definition, each size from the one below:
 * `M(2n) = [4M, 4M+2; 4M+3, 4M+1]`. A threshold is the cell's rank plus a
 * half over the cell count, so the mean is exactly a half and a tone that
 * lands on a step is never pushed off it.
 */
export function bayer(size: 2 | 4 | 8): number[] {
  let m = [[0]];
  while (m.length < size) {
    const n = m.length;
    const next = Array.from({ length: n * 2 }, () => new Array<number>(n * 2));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = m[y][x] * 4;
        next[y][x] = v;
        next[y][x + n] = v + 2;
        next[y + n][x] = v + 3;
        next[y + n][x + n] = v + 1;
      }
    }
    m = next;
  }
  const cells = size * size;
  return m.flat().map((rank) => (rank + 0.5) / cells);
}

/**
 * The palette index a tone lands on, given its cell's threshold. The shader
 * runs the same arithmetic.
 */
export function ditherIndex(tone: number, threshold: number, count: number): number {
  return Math.min(Math.floor(tone * (count - 1) + threshold), count - 1);
}

const MATRICES = { "4": bayer(4), "8": bayer(8) } as const;

export const dither: Effect = {
  id: "dither",
  label: "Dither",
  defaults: { pixelSize: 3, matrix: "4", contrast: 100, brightness: 0 },
  controls: [
    { kind: "slider", key: "pixelSize", label: "Pixel size", min: 1, max: 24, step: 1 },
    {
      kind: "choice",
      key: "matrix",
      label: "Pattern",
      options: [
        { value: "4", label: "4 by 4" },
        { value: "8", label: "8 by 8" },
      ],
    },
    { kind: "slider", key: "contrast", label: "Contrast", min: 0, max: 200, step: 1, suffix: "%" },
    { kind: "slider", key: "brightness", label: "Brightness", min: -50, max: 50, step: 1 },
  ],
  uniforms(params) {
    const size = str(params, "matrix") === "8" ? 8 : 4;
    const thresholds = new Float32Array(64);
    thresholds.set(MATRICES[size === 8 ? "8" : "4"]);
    return {
      u_size: f(num(params, "pixelSize")),
      u_matrix: f(size),
      u_bayer: { type: "1fv", value: thresholds },
      u_contrast: f(num(params, "contrast") / 100),
      u_brightness: f(num(params, "brightness") / 100),
    };
  },
  fragment: `${PRELUDE}
uniform float u_size;
uniform float u_matrix;
uniform float u_bayer[64];
uniform float u_contrast;
uniform float u_brightness;

void main() {
  vec2 cell = floor(refCoord() / u_size);
  vec3 c = sampleAt((cell + 0.5) * u_size, u_size);
  float l = tone(luma(c), u_contrast, u_brightness);
  ivec2 m = ivec2(mod(cell, u_matrix));
  float threshold = u_bayer[m.y * int(u_matrix) + m.x];
  float steps = float(u_count - 1);
  int index = int(min(floor(l * steps + threshold), steps));
  fragColor = vec4(u_colors[index], 1.0);
}
`,
};
