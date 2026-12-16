/**
 * Halftone: a rotated grid of dots, each as large as its cell is dark, in the
 * palette's darkest colour on its lightest.
 *
 * This is an image effect and shares nothing with the halftone background
 * family that was taken out, which was an SVG generator.
 */

import { type Effect, PRELUDE, f, num, str } from "@/lib/effects/effect";

const SHAPES = { circle: 0, square: 1, line: 2 } as const;

export const halftone: Effect = {
  id: "halftone",
  label: "Halftone",
  defaults: { cellSize: 10, angle: 45, shape: "circle", contrast: 100 },
  controls: [
    { kind: "slider", key: "cellSize", label: "Cell size", min: 3, max: 60, step: 1 },
    { kind: "slider", key: "angle", label: "Angle", min: 0, max: 90, step: 1, suffix: "°" },
    {
      kind: "choice",
      key: "shape",
      label: "Dot",
      options: [
        { value: "circle", label: "Circle" },
        { value: "square", label: "Square" },
        { value: "line", label: "Line" },
      ],
    },
    { kind: "slider", key: "contrast", label: "Contrast", min: 0, max: 200, step: 1, suffix: "%" },
  ],
  uniforms(params) {
    const shape = str(params, "shape") as keyof typeof SHAPES;
    return {
      u_size: f(num(params, "cellSize")),
      u_angle: f((num(params, "angle") * Math.PI) / 180),
      u_shape: f(SHAPES[shape] ?? 0),
      u_contrast: f(num(params, "contrast") / 100),
    };
  },
  // The dot is sized by area, so a cell half as dark is half covered: the
  // radius goes with the square root of the darkness. A circle reaches the
  // cell's corners at full darkness, which is a radius of half the diagonal.
  //
  // The edge is softened over one output pixel, in the cell's own units, so a
  // dot reads round at any size without a ring of fwidth noise where one cell
  // meets the next.
  fragment: `${PRELUDE}
uniform float u_size;
uniform float u_angle;
uniform float u_shape;
uniform float u_contrast;

void main() {
  vec2 p = refCoord();
  mat2 into = rotation(-u_angle);
  vec2 q = into * p;
  vec2 cell = floor(q / u_size);
  vec2 center = (cell + 0.5) * u_size;
  vec2 at = transpose(into) * center;

  float dark = 1.0 - tone(luma(sampleAt(at, u_size)), u_contrast, 0.0);
  vec2 o = (q - center) / u_size;

  float edge;
  if (u_shape < 0.5) {
    edge = length(o) - sqrt(dark) * 0.7072;
  } else if (u_shape < 1.5) {
    edge = max(abs(o.x), abs(o.y)) - sqrt(dark) * 0.5;
  } else {
    edge = abs(o.y) - dark * 0.5;
  }

  float aa = 0.75 / (u_size * u_unit);
  float ink = 1.0 - smoothstep(-aa, aa, edge);
  fragColor = vec4(mix(u_colors[u_count - 1], u_colors[0], ink), 1.0);
}
`,
};
