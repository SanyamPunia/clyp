/**
 * The studio's renderer: an effect drawn over a picture.
 *
 * The backgrounds' renderer draws a shader behind the picture. This one takes
 * the picture, or a video's current frame, as an input texture and draws the
 * effect from it. The live canvas, the effect picker's thumbnails, a PNG and
 * the worker's encode all draw through `createEffectRenderer`, so none of them
 * can show an effect differently. It sits on the same `lib/gl.ts` as the
 * backgrounds' renderer.
 *
 * Nothing here touches the document, so the worker runs it too.
 */

import { getEffect } from "@/lib/effects";
import { type Params, type Uniform, PRELUDE, unitFor } from "@/lib/effects/effect";
import { packPalette } from "@/lib/effects/palettes";
import {
  createContext,
  createQuad,
  drawQuad,
  fitViewport,
  linkProgram,
  loseContext,
} from "@/lib/gl";

export interface EffectSettings {
  effect: string;
  params: Params;
  palette: readonly string[];
}

export interface EffectRenderer {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Uploads the source: an image, a video element, a bitmap or a `VideoFrame`. */
  setSource(source: TexImageSource, width: number, height: number): void;
  /** Draws one effect over the current source at a size and a phase. */
  draw(settings: EffectSettings, phase: number, width: number, height: number): void;
  /** Draws the source as it is, for the before half of before and after. */
  drawOriginal(width: number, height: number): void;
  dispose(): void;
}

/** The source as it is, through the same sampling every effect uses. */
const ORIGINAL = `${PRELUDE}
void main() {
  vec2 extent = u_resolution / u_unit;
  fragColor = vec4(texture(u_source, refCoord() / extent).rgb, 1.0);
}
`;

/**
 * The glyph atlas: a grid of cells a monospace glyph high and wide, white on
 * black, read through its red channel. The glyph sits in the middle of its
 * cell with room round it, so linear filtering never reaches the neighbour.
 */
const ATLAS_COLUMNS = 16;
const ATLAS_CELL = { width: 48, height: 80 };
const ATLAS_FONT = '64px ui-monospace, "SF Mono", Menlo, Consolas, monospace';

interface Compiled {
  program: WebGLProgram;
  locations: Map<string, WebGLUniformLocation | null>;
}

/**
 * A renderer bound to one canvas, or null where WebGL2 is not available.
 *
 * A program per effect, compiled on first use and kept. The source is one
 * texture with mipmaps, which is what `sampleAt` reads a cell's mean from.
 */
export function createEffectRenderer(
  canvas: HTMLCanvasElement | OffscreenCanvas,
): EffectRenderer | null {
  const gl = createContext(canvas);
  if (!gl) return null;

  const buffer = createQuad(gl);
  const programs = new Map<string, Compiled | null>();

  const source = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  let sourceSize = { width: 1, height: 1 };

  const atlas = gl.createTexture();
  let atlasKey: string | null = null;
  let atlasGrid = { columns: 1, rows: 1 };

  const compiled = (id: string, fragment: string): Compiled | null => {
    if (!programs.has(id)) {
      const program = linkProgram(gl, fragment);
      programs.set(id, program ? { program, locations: new Map() } : null);
    }
    return programs.get(id) ?? null;
  };

  const location = (c: Compiled, name: string) => {
    if (!c.locations.has(name)) {
      c.locations.set(name, gl.getUniformLocation(c.program, name));
    }
    return c.locations.get(name) ?? null;
  };

  const set = (c: Compiled, name: string, uniform: Uniform) => {
    const at = location(c, name);
    if (uniform.type === "1f") gl.uniform1f(at, uniform.value);
    else if (uniform.type === "1i") gl.uniform1i(at, uniform.value);
    else gl.uniform1fv(at, uniform.value);
  };

  const begin = (c: Compiled, width: number, height: number) => {
    const size = fitViewport(gl, width, height);
    gl.useProgram(c.program);
    set(c, "u_source", { type: "1i", value: 0 });
    gl.uniform2f(location(c, "u_sourceSize"), sourceSize.width, sourceSize.height);
    gl.uniform2f(location(c, "u_resolution"), size.width, size.height);
    set(c, "u_unit", { type: "1f", value: unitFor(size.width, size.height) });
  };

  const buildAtlas = (glyphs: string[]) => {
    const key = glyphs.join("\u0000");
    if (key === atlasKey) return;
    atlasKey = key;

    const columns = Math.min(ATLAS_COLUMNS, glyphs.length);
    const rows = Math.ceil(glyphs.length / columns);
    const sheet = new OffscreenCanvas(
      columns * ATLAS_CELL.width,
      rows * ATLAS_CELL.height,
    );
    const ctx = sheet.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.fillStyle = "#fff";
    ctx.font = ATLAS_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    glyphs.forEach((glyph, n) => {
      ctx.fillText(
        glyph,
        ((n % columns) + 0.5) * ATLAS_CELL.width,
        (Math.floor(n / columns) + 0.5) * ATLAS_CELL.height,
      );
    });

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    atlasGrid = { columns, rows };
  };

  return {
    canvas,
    setSource(image, width, height) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, source);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      sourceSize = { width: Math.max(1, width), height: Math.max(1, height) };
    },
    draw(settings, phase, width, height) {
      const effect = getEffect(settings.effect);
      if (!effect) return;
      const c = compiled(effect.id, effect.fragment);
      if (!c) return;

      if (effect.glyphs) buildAtlas(effect.glyphs(settings.params));
      begin(c, width, height);

      const { data, count } = packPalette(settings.palette);
      gl.uniform3fv(location(c, "u_colors"), data);
      set(c, "u_count", { type: "1i", value: count });
      set(c, "u_phase", { type: "1f", value: phase });
      for (const [name, uniform] of Object.entries(effect.uniforms(settings.params))) {
        set(c, name, uniform);
      }
      if (effect.glyphs) {
        set(c, "u_atlas", { type: "1i", value: 1 });
        gl.uniform2f(location(c, "u_atlasGrid"), atlasGrid.columns, atlasGrid.rows);
        set(c, "u_glyphs", {
          type: "1f",
          value: effect.glyphs(settings.params).length,
        });
      }
      drawQuad(gl);
    },
    drawOriginal(width, height) {
      const c = compiled("original", ORIGINAL);
      if (!c) return;
      begin(c, width, height);
      drawQuad(gl);
    },
    dispose() {
      for (const c of programs.values()) if (c) gl.deleteProgram(c.program);
      gl.deleteTexture(source);
      gl.deleteTexture(atlas);
      gl.deleteBuffer(buffer);
      loseContext(gl);
    },
  };
}

/**
 * One renderer shared by the effect picker's thumbnails.
 *
 * A browser keeps a handful of live WebGL contexts and drops the oldest past
 * that, so each thumbnail draws here and copies the frame onto its own 2D
 * canvas, the way the background swatches share theirs.
 */
let shared: EffectRenderer | null | undefined;

export function sharedEffectRenderer(): EffectRenderer | null {
  if (shared !== undefined) return shared;
  shared =
    typeof OffscreenCanvas === "undefined"
      ? null
      : createEffectRenderer(new OffscreenCanvas(1, 1));
  return shared;
}
