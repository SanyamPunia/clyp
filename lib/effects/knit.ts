/**
 * Knit: the picture as stockinette, rows of V-shaped stitches, each in its
 * cell's colour snapped to the palette.
 *
 * A stitch is two leaning ovals meeting at the bottom. The ovals run taller
 * than their row, so each one overlaps the rows above and below it, which is
 * what makes the rows read as interlocked rather than as tiles. The shader
 * draws the row below, this row, then the row above, so a stitch hangs over
 * the top of the one under it.
 */

import { type Effect, PRELUDE, f, num } from "@/lib/effects/effect";

/** A row's height over a stitch's width. */
export const ROW_RATIO = 0.75;

export const knit: Effect = {
  id: "knit",
  label: "Knit",
  defaults: { stitchSize: 18, tension: 22, shading: 60 },
  controls: [
    { kind: "slider", key: "stitchSize", label: "Stitch size", min: 6, max: 60, step: 1 },
    { kind: "slider", key: "tension", label: "Lean", min: 0, max: 40, step: 1, suffix: "°" },
    { kind: "slider", key: "shading", label: "Yarn shading", min: 0, max: 100, step: 1, suffix: "%" },
  ],
  uniforms(params) {
    return {
      u_size: f(num(params, "stitchSize")),
      u_lean: f((num(params, "tension") * Math.PI) / 180),
      u_shading: f(num(params, "shading") / 100),
    };
  },
  fragment: `${PRELUDE}
uniform float u_size;
uniform float u_lean;
uniform float u_shading;

/**
 * One leg of a stitch, as a shade in 0 to 1, or -1 outside it. \`side\` is -1
 * for the left leg and 1 for the right. Both lean in towards the bottom.
 */
float leg(vec2 local, float side) {
  vec2 d = local - vec2(side * 0.2, 0.05);
  float a = -side * u_lean;
  float along = dot(d, vec2(sin(a), cos(a)));
  float across = dot(d, vec2(cos(a), -sin(a)));
  float e = length(vec2(across / 0.19, along / 0.5));
  if (e > 1.0) return -1.0;
  float body = 1.0 - u_shading * e * e * 0.75;
  float twist = 0.9 + 0.1 * sin((along * 3.0 + across * 1.2) * 18.0);
  return body * mix(1.0, twist, u_shading);
}

void main() {
  vec2 p = refCoord();
  vec2 cellSize = vec2(u_size, u_size * ${ROW_RATIO});
  vec2 base = floor(p / cellSize);

  vec3 color = nearest(sampleAt((base + 0.5) * cellSize, u_size)) * 0.22;
  for (int row = 1; row >= -1; row--) {
    vec2 cell = base + vec2(0.0, float(row));
    vec2 local = (p - (cell + 0.5) * cellSize) / u_size;
    vec3 yarn = nearest(sampleAt((cell + 0.5) * cellSize, u_size));
    float left = leg(local, -1.0);
    float right = leg(local, 1.0);
    float shade = max(left, right);
    if (shade >= 0.0) color = yarn * shade;
  }
  fragColor = vec4(color, 1.0);
}
`,
};
