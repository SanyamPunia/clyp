import { expect, test, type Page } from "@playwright/test";

import { readFileSync } from "node:fs";

import { CLIP_SECONDS, fixture, readVideo, settle } from "./helpers";

const EFFECT_IDS = ["dither", "halftone", "ascii", "knit"] as const;

/**
 * The studio, driven the way a reader drives it, with every claim read back
 * out of the file it wrote.
 */

async function openStudio(page: Page) {
  await page.goto("/studio");
  await expect(page.getByText(/sample/i).first()).toBeVisible();
}

async function dropImage(page: Page) {
  await page.locator('input[type="file"]').first().setInputFiles(fixture("shot.png"));
  await expect(page.getByLabel("480 by 300 pixels")).toBeVisible();
}

/**
 * Drops the clip in and pauses it, as the editor's specs do. A clip left
 * playing has the headless browser's software GPU drawing an effect at full
 * frame rate for the rest of the run, and every spec after it slows down.
 */
async function dropClip(page: Page, { play = false } = {}) {
  await page.locator('input[type="file"]').first().setInputFiles(fixture("clip.mp4"));
  await expect(page.getByLabel("640 by 360 pixels")).toBeVisible();
  if (!play) {
    await page.evaluate(() => document.querySelector("video")?.pause());
  }
}

/** Pauses the clip at a time and waits for the frame to land. */
async function seekStudio(page: Page, seconds: number) {
  await page.evaluate(
    (at) =>
      new Promise<void>((done) => {
        const video = document.querySelector("video")!;
        video.pause();
        video.addEventListener("seeked", () => done(), { once: true });
        video.currentTime = at;
      }),
    seconds,
  );
  await page.waitForTimeout(300);
}

/** The live canvas's pixels, as a count of colours and a cheap hash. */
const liveCanvas = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("[data-studio-canvas]")!;
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext("2d")!;
    ctx.drawImage(canvas, 0, 0);
    const px = ctx.getImageData(0, 0, copy.width, copy.height).data;
    const seen = new Set<number>();
    let hash = 0;
    for (let i = 0; i < px.length; i += 4) {
      const c = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
      seen.add(c);
      hash = (hash * 31 + c) | 0;
    }
    return { colours: seen.size, hash };
  });

/** An effect is a radio behind its thumbnail, pressed through its label. */
const pickEffect = (page: Page, id: string) =>
  page.locator(`label[for="effect-${id}"]`).click();

/** A slider's own readout, beside its label. */
const readout = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator("xpath=following-sibling::span");

async function download(page: Page, scale?: 1 | 2): Promise<Buffer> {
  const started = page.waitForEvent("download", { timeout: 180_000 });
  await page.getByRole("button", { name: /^Download/ }).first().click();
  const dialog = page.getByRole("dialog");
  if (scale) await dialog.locator(`label[for="studio-scale-${scale}"]`).click();
  await dialog.getByRole("button", { name: "Download" }).click();
  const file = await started;
  return readFileSync((await file.path())!);
}

/** Every distinct colour in a PNG, read in the browser. */
async function colours(page: Page, bytes: Buffer) {
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(data)], { type: "image/png" }),
    );
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const seen = new Set<string>();
    for (let i = 0; i < px.length; i += 4) {
      seen.add(
        `#${[px[i], px[i + 1], px[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`,
      );
    }
    return { width: bitmap.width, height: bitmap.height, colours: [...seen].sort() };
  }, [...bytes]);
}

test.describe("the studio", () => {
  test("opens live on a sample, before anything is dropped", async ({ page }) => {
    await openStudio(page);
    await expect(page.getByRole("button", { name: /^Download/ })).toBeEnabled();
    await expect(page.getByRole("radio", { name: "Dither" })).toBeChecked();
  });

  test("a dither reaches the PNG in the palette's colours and nothing else", async ({
    page,
  }) => {
    await openStudio(page);
    await dropImage(page);
    const png = await colours(page, await download(page, 2));
    expect(png.width).toBe(960);
    expect(png.height).toBe(600);
    expect(png.colours).toEqual(["#121212", "#f1ede4"]);
  });

  test("switches effects, moves a slider, and takes the change back", async ({ page }) => {
    await openStudio(page);
    await dropImage(page);
    await pickEffect(page, "halftone");
    await expect(page.getByRole("radio", { name: "Halftone" })).toBeChecked();
    await expect(readout(page, "Cell size")).toHaveText("10");
    // Two edits inside one settle window are one undo entry, by design.
    await settle(page);

    await page.getByRole("slider", { name: "Cell size" }).focus();
    for (let n = 0; n < 5; n++) await page.keyboard.press("ArrowRight");
    await expect(readout(page, "Cell size")).toHaveText("15");
    await settle(page);

    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("ControlOrMeta+z");
    await expect(readout(page, "Cell size")).toHaveText("10");

    // Each effect keeps its own params, so going away and back finds them.
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(readout(page, "Cell size")).toHaveText("15");
    await pickEffect(page, "knit");
    await pickEffect(page, "halftone");
    await expect(readout(page, "Cell size")).toHaveText("15");
  });

  test("a palette is one press, and the file follows it", async ({ page }) => {
    await openStudio(page);
    await dropImage(page);
    await page.getByRole("radio", { name: "Riso" }).click();
    await expect(page.getByRole("radio", { name: "Riso" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const png = await colours(page, await download(page, 1));
    expect(png.colours.every((c) => ["#1d1a5e", "#ff5e7e", "#fff4e0"].includes(c))).toBe(
      true,
    );
  });

  test("holding B shows the original", async ({ page }) => {
    await openStudio(page);
    const original = page.getByRole("button", { name: /Original/ });
    await expect(original).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.down("b");
    await expect(original).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.up("b");
    await expect(original).toHaveAttribute("aria-pressed", "false");
  });

  test("a share link opens the same settings over the sample", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openStudio(page);
    await dropImage(page);
    await pickEffect(page, "ascii");
    await page.getByRole("slider", { name: "Cell size" }).focus();
    for (let n = 0; n < 4; n++) await page.keyboard.press("ArrowRight");
    await page.getByRole("radio", { name: "Ocean" }).click();

    await page.getByRole("button", { name: "Copy a link to these settings" }).click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/\/studio#s=[A-Za-z0-9_-]+$/);

    const fresh = await context.newPage();
    await fresh.goto(link);
    await expect(fresh.getByText("Shared settings on a sample.")).toBeVisible();
    await expect(fresh.getByRole("radio", { name: "ASCII" })).toBeChecked();
    await expect(readout(fresh, "Cell size")).toHaveText("18");
    await expect(fresh.getByRole("radio", { name: "Ocean" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    // Read once and taken off the address bar, so a reload keeps what
    // changes next rather than reapplying the link over it.
    await expect.poll(() => fresh.evaluate(() => window.location.hash)).toBe("");
  });

  test("a clip exports through the effect at its own length", async ({ page }) => {
    await openStudio(page);
    await page.locator('input[type="file"]').first().setInputFiles(fixture("clip.mp4"));
    await expect(page.getByLabel("640 by 360 pixels")).toBeVisible();
    await page.getByRole("radio", { name: "Grey" }).click();

    const video = await readVideo(page, await download(page), [0.5, 2.5, 4.5]);
    expect(Math.abs(video.duration - CLIP_SECONDS)).toBeLessThan(0.15);
    // The clip is flat red, blue and magenta there. Through a grey palette
    // every frame comes out grey, so no band of the source survives.
    for (const colour of video.colours) expect(colour).toMatch(/^other\(/);
  });

  for (const id of EFFECT_IDS) {
    test(`${id} draws live on a clip and changes as it plays`, async ({ page }) => {
      await openStudio(page);
      await dropClip(page);
      await pickEffect(page, id);
      // Riso puts red and blue on different colours. Through Ink both are
      // nearer the dark one, and a knit of either is the same picture.
      await page.getByRole("radio", { name: "Riso" }).click();
      await seekStudio(page, 0.5);
      const red = await liveCanvas(page);
      await seekStudio(page, 2.5);
      const blue = await liveCanvas(page);
      // Something is drawn, and a new frame of the clip is a new picture.
      expect(red.colours).toBeGreaterThan(1);
      expect(blue.hash).not.toBe(red.hash);
    });

    test(`${id} reaches a PNG at the picture's size, distinct from the others`, async ({
      page,
    }) => {
      await openStudio(page);
      await dropImage(page);
      await pickEffect(page, id);
      const png = await colours(page, await download(page, 1));
      expect(png.width).toBe(480);
      expect(png.height).toBe(300);
      expect(png.colours.length).toBeGreaterThan(1);
    });

    test(`${id} exports a clip through the effect`, async ({ page }) => {
      await openStudio(page);
      await dropClip(page);
      await pickEffect(page, id);
      await page.getByRole("radio", { name: "Grey" }).click();
      const video = await readVideo(page, await download(page), [0.5, 2.5, 4.5]);
      expect(Math.abs(video.duration - CLIP_SECONDS)).toBeLessThan(0.15);
      for (const colour of video.colours) expect(colour).toMatch(/^other\(/);
    });
  }

  test("the four effects write four different PNGs", async ({ page }) => {
    await openStudio(page);
    await dropImage(page);
    const files = new Set<string>();
    for (const id of EFFECT_IDS) {
      await pickEffect(page, id);
      files.add((await download(page, 1)).toString("base64"));
    }
    expect(files.size).toBe(EFFECT_IDS.length);
  });

  test("Cancel stops an encode, closes the dialog and writes nothing", async ({ page }) => {
    await openStudio(page);
    await dropClip(page);
    let downloaded = false;
    page.on("download", () => {
      downloaded = true;
    });
    await page.getByRole("button", { name: /^Download/ }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('label[for="studio-scale-2"]').click();
    await dialog.getByRole("button", { name: "Download" }).click();
    await expect(dialog.getByRole("button", { name: "Rendering" })).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await page.waitForTimeout(4_000);
    expect(downloaded).toBe(false);
    await expect(page.getByText("Export failed")).toHaveCount(0);
  });

  test("Copy puts the effect on the clipboard as a PNG", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openStudio(page);
    await dropImage(page);
    await page.getByRole("button", { name: /^Copy(?! a link)/ }).click();
    await expect(page.getByText("Copied to clipboard")).toBeVisible();
    const copied = await page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const blob = await item.getType("image/png");
      const bitmap = await createImageBitmap(blob);
      return { types: item.types, width: bitmap.width, height: bitmap.height };
    });
    expect(copied).toEqual({ types: ["image/png"], width: 480, height: 300 });
  });

  test("From picture builds a four-step palette off the picture", async ({ page }) => {
    await openStudio(page);
    await dropImage(page);
    await page.getByRole("button", { name: "From picture" }).click();
    await expect(page.getByText("4 colours")).toBeVisible();
    // A palette of its own, so no preset is checked.
    await expect(page.locator('[role="radiogroup"][aria-label="Palette"] [aria-checked="true"]')).toHaveCount(0);
  });

  test("a pasted picture replaces the sample", async ({ page }) => {
    await openStudio(page);
    const bytes = readFileSync(fixture("shot.png"));
    await page.evaluate((data) => {
      const file = new File([new Uint8Array(data)], "pasted.png", { type: "image/png" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      window.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true }),
      );
    }, [...bytes]);
    await expect(page.getByLabel("480 by 300 pixels")).toBeVisible();
  });

  test("under reduced motion a clip still plays, since it is the reader's content", async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await openStudio(page);
    await dropClip(page, { play: true });
    const at = await page.evaluate(() => document.querySelector("video")!.currentTime);
    await expect
      .poll(() => page.evaluate(() => document.querySelector("video")!.currentTime))
      .toBeGreaterThan(at + 0.3);
    await context.close();
  });

  test("fits a phone without scrolling sideways", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openStudio(page);
    await expect(page.getByRole("button", { name: /^Download/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBe(0);
  });
});
