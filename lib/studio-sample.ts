/**
 * The picture the studio shows before anything is dropped, and under a share
 * link opened without one.
 *
 * It is painted rather than shipped as a file: a photograph needs a licence
 * and weighs hundreds of kilobytes, and this is a few lines that run once. It
 * is built to show the effects off rather than to be looked at: a smooth sky
 * for the dither's ramp, a bright disc for the halftone's dot sizes, and hard
 * ridges for the ASCII and knit cells to catch.
 */

export const SAMPLE_NAME = "sample";
const WIDTH = 1600;
const HEIGHT = 1000;

/** Ridges from back to front: how high, how rough, and their colour. */
const RIDGES = [
  { base: 0.58, rough: 0.06, color: "#6b5fa8" },
  { base: 0.66, rough: 0.08, color: "#4a3f86" },
  { base: 0.76, rough: 0.07, color: "#2c2560" },
  { base: 0.88, rough: 0.05, color: "#17123a" },
] as const;

export function paintSample(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, "#1b1f5e");
  sky.addColorStop(0.45, "#d0587e");
  sky.addColorStop(0.7, "#ffb27a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const sun = { x: WIDTH * 0.66, y: HEIGHT * 0.52, r: HEIGHT * 0.17 };
  const glow = ctx.createRadialGradient(sun.x, sun.y, sun.r * 0.6, sun.x, sun.y, sun.r * 3);
  glow.addColorStop(0, "rgba(255, 236, 190, 0.65)");
  glow.addColorStop(1, "rgba(255, 236, 190, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "#fff2d4";
  ctx.beginPath();
  ctx.arc(sun.x, sun.y, sun.r, 0, Math.PI * 2);
  ctx.fill();

  // Each ridge is a sum of sines with fixed phases, so the picture is the
  // same on every load and in every browser.
  RIDGES.forEach((ridge, n) => {
    ctx.fillStyle = ridge.color;
    ctx.beginPath();
    ctx.moveTo(0, HEIGHT);
    for (let x = 0; x <= WIDTH; x += 8) {
      const t = x / WIDTH;
      const y =
        ridge.base +
        ridge.rough *
          (Math.sin(t * 9 + n * 1.7) * 0.6 +
            Math.sin(t * 23 + n * 0.9) * 0.3 +
            Math.sin(t * 61 + n * 2.3) * 0.1);
      ctx.lineTo(x, y * HEIGHT);
    }
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.closePath();
    ctx.fill();
  });

  return canvas;
}
