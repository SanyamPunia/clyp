/**
 * What an effect is, and the parts of every effect's shader they share.
 *
 * An effect is data: its defaults, its controls and its fragment shader. The
 * studio renders its controls from `controls` rather than from JSX of its own,
 * and the renderer sets its uniforms from `uniforms`, which is a pure function
 * of the params so a spec can check it without a GPU.
 */

import { MAX_SHADER_COLORS } from "@/lib/shader";

export type ParamValue = number | string | boolean;
export type Params = Record<string, ParamValue>;

/**
 * A control that only applies while another param holds one value, such as a
 * custom character set's text field.
 */
interface When {
  key: string;
  value: ParamValue;
}

export type Control =
  | {
      kind: "slider";
      key: string;
      label: string;
      min: number;
      max: number;
      step: number;
      suffix?: string;
      when?: When;
    }
  | {
      kind: "choice";
      key: string;
      label: string;
      options: readonly { value: string; label: string }[];
      when?: When;
    }
  | { kind: "toggle"; key: string; label: string; when?: When }
  | {
      kind: "text";
      key: string;
      label: string;
      placeholder: string;
      maxLength: number;
      when?: When;
    };

export type Uniform =
  | { type: "1f"; value: number }
  | { type: "1i"; value: number }
  | { type: "1fv"; value: Float32Array };

export interface Effect {
  id: string;
  label: string;
  defaults: Params;
  controls: readonly Control[];
  /** The body after `PRELUDE`: its own uniforms and `main`. */
  fragment: string;
  uniforms(params: Params): Record<string, Uniform>;
  /** The glyphs to build an atlas of, for an effect that draws text. */
  glyphs?(params: Params): string[];
}

/**
 * Sizes are in reference units, a thousandth of the picture's longer edge.
 *
 * A pixel of the output would make the preview and the file disagree: the
 * preview draws at screen size and a 2x export at twice the picture, so a
 * 4px dither would be three different pictures. In reference units the cell
 * grid is the same fraction of the picture at every size it is drawn at.
 */
export const REFERENCE_EDGE = 1000;

/** Output pixels per reference unit, for a picture drawn at this size. */
export function unitFor(width: number, height: number): number {
  return Math.max(width, height) / REFERENCE_EDGE;
}

export const f = (value: number): Uniform => ({ type: "1f", value });
export const i = (value: number): Uniform => ({ type: "1i", value });

/** A param as a number, for a param the sanitizer has already typed. */
export function num(params: Params, key: string): number {
  const value = params[key];
  return typeof value === "number" ? value : 0;
}

export function str(params: Params, key: string): string {
  const value = params[key];
  return typeof value === "string" ? value : "";
}

export function bool(params: Params, key: string): boolean {
  return params[key] === true;
}

/**
 * Whether a control applies under these params. One that does not is shown
 * disabled, the way the grain amount follows the grain switch.
 */
export function applies(control: Control, params: Params): boolean {
  return !control.when || params[control.when.key] === control.when.value;
}

/**
 * Params read from anywhere untrusted, a share link or an older build's
 * storage, made safe. Every key the effect declares is present and typed,
 * numbers are clamped into their range and onto their step, a choice is one
 * of its options, and anything the effect does not declare is dropped.
 */
export function sanitizeParams(effect: Effect, raw: unknown): Params {
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: Params = { ...effect.defaults };

  for (const control of effect.controls) {
    const value = source[control.key];
    if (control.kind === "slider") {
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      const stepped =
        control.min +
        Math.round((value - control.min) / control.step) * control.step;
      // Rounded to the step's own decimals, so 0.1 steps do not land on
      // 0.30000000000000004 and fail an equality with the slider's value.
      const decimals = (String(control.step).split(".")[1] ?? "").length;
      out[control.key] = Number(
        Math.min(Math.max(stepped, control.min), control.max).toFixed(decimals),
      );
    } else if (control.kind === "choice") {
      if (control.options.some((option) => option.value === value)) {
        out[control.key] = value as string;
      }
    } else if (control.kind === "toggle") {
      if (typeof value === "boolean") out[control.key] = value;
    } else if (typeof value === "string") {
      out[control.key] = value.slice(0, control.maxLength);
    }
  }
  return out;
}

/**
 * The uniforms and helpers every effect starts from.
 *
 * `refCoord` is the fragment in reference units with y running down, the way
 * the DOM counts. `sampleAt` reads the picture at a point in those units,
 * averaged over a cell of the given size: the source carries mipmaps, and the
 * level is the cell's size in source texels, so a cell's colour is its area's
 * mean rather than whichever texel sits under its centre. A centre sample
 * shimmers on a video and throws away most of a large photo.
 */
export const PRELUDE = `#version 300 es
precision highp float;

uniform sampler2D u_source;
uniform vec2 u_sourceSize;
uniform vec2 u_resolution;
uniform float u_unit;
uniform float u_phase;
uniform vec3 u_colors[${MAX_SHADER_COLORS}];
uniform int u_count;

out vec4 fragColor;

vec2 refCoord() {
  vec2 frag = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  return frag / u_unit;
}

vec3 sampleAt(vec2 p, float size) {
  vec2 extent = u_resolution / u_unit;
  float texels = size * u_sourceSize.x / extent.x;
  return textureLod(u_source, p / extent, log2(max(texels, 1.0))).rgb;
}

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

/** Contrast about the middle, then brightness, both as fractions. */
float tone(float l, float contrast, float brightness) {
  return clamp((l - 0.5) * contrast + 0.5 + brightness, 0.0, 1.0);
}

/** The palette colour nearest a colour. */
vec3 nearest(vec3 c) {
  vec3 best = u_colors[0];
  float bestD = 1e9;
  for (int n = 0; n < ${MAX_SHADER_COLORS}; n++) {
    if (n >= u_count) break;
    vec3 d = c - u_colors[n];
    float dd = dot(d, d);
    if (dd < bestD) {
      bestD = dd;
      best = u_colors[n];
    }
  }
  return best;
}

mat2 rotation(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, s, -s, c);
}
`;
