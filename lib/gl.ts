/**
 * The WebGL2 plumbing every renderer here shares.
 *
 * Two renderers draw a full-screen quad through a fragment shader: the moving
 * backgrounds in `lib/shader.ts` and the studio's effects in
 * `lib/effect-renderer.ts`. The context options, the compile and link, and the
 * quad live here once, so the two cannot drift into two ways of setting up the
 * same thing.
 *
 * Nothing here touches the document, so the encode's worker runs it too.
 */

/** The one vertex stage: two triangles over the whole viewport. */
const QUAD_VERTEX = `#version 300 es
in vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

/**
 * Bound to location 0 before linking, so one quad serves every program on a
 * context without looking its attribute up per program.
 */
const POSITION = 0;

/**
 * A WebGL2 context, or null where there is none.
 *
 * `preserveDrawingBuffer` is on so a frame can be copied out with `drawImage`
 * after the draw has returned, which is how swatches, stills and the encode
 * read it. Every output is opaque, so there is no alpha channel to keep.
 */
export function createContext(
  canvas: HTMLCanvasElement | OffscreenCanvas,
): WebGL2RenderingContext | null {
  return canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: true,
    premultipliedAlpha: false,
  }) as WebGL2RenderingContext | null;
}

/**
 * Compiles a fragment shader against the quad's vertex stage and links them.
 * A failure logs the driver's own message and answers null.
 */
export function linkProgram(
  gl: WebGL2RenderingContext,
  fragmentSource: string,
): WebGLProgram | null {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(shader));
      return null;
    }
    return shader;
  };
  const vertex = compile(gl.VERTEX_SHADER, QUAD_VERTEX);
  const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertex || !fragment) return null;

  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.bindAttribLocation(program, POSITION, "a_position");
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));
    return null;
  }
  return program;
}

/** Uploads the quad and points the position attribute at it. Once a context. */
export function createQuad(gl: WebGL2RenderingContext): WebGLBuffer {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(POSITION);
  gl.vertexAttribPointer(POSITION, 2, gl.FLOAT, false, 0, 0);
  return buffer;
}

/**
 * Sizes the canvas to whole pixels and the viewport to match. Answers the size
 * drawn at, since the caller hands the same numbers to its shader.
 */
export function fitViewport(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
): { width: number; height: number } {
  const canvas = gl.canvas;
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  gl.viewport(0, 0, w, h);
  return { width: w, height: h };
}

export function drawQuad(gl: WebGL2RenderingContext): void {
  gl.drawArrays(gl.TRIANGLES, 0, 6);
}

/** Releases the context now rather than whenever the collector gets to it. */
export function loseContext(gl: WebGL2RenderingContext): void {
  gl.getExtension("WEBGL_lose_context")?.loseContext();
}
