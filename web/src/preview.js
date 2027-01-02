// PDF.js, loaded only when a page must be shown or compared. Scripting is never loaded.
import { Strength } from "./engine.js";

const VENDOR = new URL("../vendor/pdfjs/", import.meta.url);
const MAX_PIXELS = 16_000_000;
const MAX_PHOTO_PIXELS = 4_000_000;
const CHECK_DPI = 144;
/** Chromium stores color at half the resolution below quality 1, which blurs small colored text. */
const JPEG_QUALITIES = [0.92, 1];
const BLOCK = 8;

/**
 * Documented tolerance, in levels from 0 to 255. Measured values are in docs/decisions.md.
 * `pixel`: largest change of any pixel. `mean`: average change over the page.
 * `smooth`: the same average after a 3 x 3 blur, which hides grain but not a darker or shifted page.
 * `block`: largest shift of the average color of any 8 x 8 block after the blur, which catches one
 * missing letter. Lossless still allows 2 levels, because some browsers add noise to canvas reads.
 */
export const TOLERANCE = Object.freeze({
  [Strength.NIBBLE]: { pixel: 2, mean: 2, smooth: 2, block: 2 },
  [Strength.BITE]: { pixel: 255, mean: 5, smooth: 2.5, block: 20 },
  [Strength.DRAIN]: { pixel: 255, mean: 8.5, smooth: 4.2, block: 30 },
  /** A photo drawn by the browser against its page drawn by PDF.js: two ways of scaling and of handling color. */
  photo: { pixel: 255, mean: 6, smooth: 5, block: 25 },
  /** A page saved as an image and opened again, against the drawing it was saved from. */
  "image/jpeg": { pixel: 255, mean: 4, smooth: 2.5, block: 12 },
  "image/png": { pixel: 2, mean: 2, smooth: 2, block: 2 },
});

let library;
async function pdfjs() {
  library ??= import(new URL("pdf.min.mjs", VENDOR).href).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", VENDOR).href;
    return lib;
  });
  return library;
}

/** Opens a File or Blob. Call `destroy()` on the result when done. */
export async function openPreview(blob) {
  const lib = await pdfjs();
  const task = lib.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    cMapUrl: new URL("cmaps/", VENDOR).href,
    cMapPacked: true,
    standardFontDataUrl: new URL("standard_fonts/", VENDOR).href,
    wasmUrl: new URL("wasm/", VENDOR).href,
    iccUrl: new URL("iccs/", VENDOR).href,
    isEvalSupported: false,
    enableXfa: false,
    verbosity: 0,
  });
  const pdf = await task.promise;
  return { pdf, destroy: () => task.destroy() };
}

/** `turn` is added to the rotation the page already has. */
export async function renderPage(pdf, number, dpi, turn = 0) {
  const page = await pdf.getPage(number);
  const rotation = (page.rotate + turn) % 360;
  const natural = page.getViewport({ scale: dpi / 72, rotation });
  const shrink = Math.min(1, Math.sqrt(MAX_PIXELS / (natural.width * natural.height)));
  const viewport = page.getViewport({ scale: (dpi / 72) * shrink, rotation });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const canvasContext = canvas.getContext("2d", { willReadFrequently: true });
  await page.render({ canvas, canvasContext, viewport, background: "#ffffff" }).promise;
  page.cleanup();
  return canvas;
}

/** The same page with its color profile switched off, or null when it has none. */
async function withoutProfile(page) {
  const bytes = new Uint8Array(await page.arrayBuffer());
  const from = "/ColorSpace[/ICCBased 6 0 R]";
  // The engine writes this before the picture, and a name of the same length keeps every offset right.
  const at = new TextDecoder("latin1").decode(bytes.subarray(0, 4096)).indexOf(from);
  if (at < 0) return null;
  const components = /\/N 1\//.test(new TextDecoder("latin1").decode(bytes)) ? "/DeviceGray" : "/DeviceRGB";
  bytes.set(new TextEncoder().encode(`/ColorSpace${components}`.padEnd(from.length)), at);
  return new Blob([bytes]);
}

/**
 * Compares a photo, as the browser shows it, with the one-page PDF made from it. Returns { ok, ...difference }.
 * Firefox can ignore color profiles when it draws a photo, and PDF.js never does. Then the colors
 * differ although the picture is the same, so the page is compared once more without its profile.
 */
export async function comparePhoto(photo, page) {
  const picture = new Image();
  const url = URL.createObjectURL(photo);
  picture.src = url;
  try {
    await picture.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  const verdict = await comparePicture(picture, page);
  if (verdict.ok) return verdict;
  const plain = await withoutProfile(page);
  return plain ? comparePicture(picture, plain) : verdict;
}

async function comparePicture(picture, page) {
  const { pdf, destroy } = await openPreview(page);
  try {
    const { width, height } = (await pdf.getPage(1)).getViewport({ scale: 1 });
    // Close to one pixel per photo pixel, where the two ways of scaling agree the most.
    const scale = Math.min(picture.naturalWidth / width, Math.sqrt(MAX_PHOTO_PIXELS / (width * height)));
    const drawn = await renderPage(pdf, 1, 72 * scale);
    const canvas = document.createElement("canvas");
    canvas.width = drawn.width;
    canvas.height = drawn.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    // The page rarely has a whole number of pixels, and both must leave the same sliver at the edge.
    context.drawImage(picture, 0, 0, width * scale, height * scale);
    const sameShape = Math.abs((picture.naturalWidth * height) / (picture.naturalHeight * width) - 1) < 0.02;
    const difference = measureDifference(pixelsOf(canvas), pixelsOf(drawn), drawn.width, drawn.height);
    return { ok: sameShape && Object.keys(TOLERANCE.photo).every((key) => difference[key] <= TOLERANCE.photo[key]), ...difference };
  } finally {
    destroy();
  }
}

/**
 * Draws a page, saves it as `type` ("image/jpeg" or "image/png"), and opens the saved image again to
 * compare it with the drawing. `reduced` tells that the page was too large for the chosen dpi.
 * Returns { ok, reason, blob, reduced }, where reason is "unreadable" or "pixels".
 */
export async function pageImage(pdf, number, dpi, type) {
  if (!canReadPixels()) return { ok: false, reason: "unreadable" };
  const canvas = await renderPage(pdf, number, dpi);
  const { width, height } = canvas;
  const page = await pdf.getPage(number);
  const reduced = width < Math.floor(page.getViewport({ scale: dpi / 72 }).width);
  const context = canvas.getContext("2d");
  const drawing = context.getImageData(0, 0, width, height);
  let result;
  for (const quality of type === "image/jpeg" ? JPEG_QUALITIES : [undefined]) {
    if (result) context.putImageData(drawing, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    // A browser that cannot write the type gives another one, or nothing when memory is short.
    if (blob?.type !== type) throw new Error("no image");
    const saved = await createImageBitmap(blob);
    const sameSize = saved.width === width && saved.height === height;
    context.clearRect(0, 0, width, height);
    context.drawImage(saved, 0, 0);
    saved.close();
    const difference = measureDifference(drawing.data, pixelsOf(canvas), width, height);
    const ok = sameSize && Object.keys(TOLERANCE[type]).every((key) => difference[key] <= TOLERANCE[type][key]);
    result = { ok, reason: ok ? null : "pixels", blob, reduced, ...difference };
    if (ok) break;
  }
  // Phones keep the memory of a canvas until it has no size.
  canvas.width = canvas.height = 0;
  return result;
}

/** Some privacy settings return made-up pixels. Then a comparison would prove nothing. */
function canReadPixels() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#c86432";
  context.fillRect(0, 0, 32, 32);
  const { data } = context.getImageData(0, 0, 32, 32);
  const expected = [200, 100, 50, 255];
  return data.every((value, i) => Math.abs(value - expected[i % 4]) <= 2);
}

export function measureDifference(a, b, width, height) {
  const across = Math.ceil(width / BLOCK);
  const shift = new Float64Array(across * 3);
  let pixel = 0;
  let sum = 0;
  let smoothSum = 0;
  let block = 0;

  /** Differences of one row, each already added to its left and right neighbors. */
  const readRow = (y) => {
    const row = new Int16Array(width * 3);
    const at = (x, c) => {
      const i = (y * width + Math.min(Math.max(x, 0), width - 1)) * 4 + c;
      return a[i] - b[i];
    };
    for (let c = 0; c < 3; c++) {
      let left = at(0, c);
      let here = left;
      for (let x = 0; x < width; x++) {
        const right = at(x + 1, c);
        row[x * 3 + c] = left + here + right;
        sum += Math.abs(here);
        if (Math.abs(here) > pixel) pixel = Math.abs(here);
        left = here;
        here = right;
      }
    }
    return row;
  };

  let here = readRow(0);
  let above = here;
  for (let y = 0; y < height; y++) {
    const below = y + 1 < height ? readRow(y + 1) : here;
    for (let x = 0, i = 0; x < width; x++) {
      const slot = ((x / BLOCK) | 0) * 3;
      for (let c = 0; c < 3; c++, i++) {
        const smooth = (above[i] + here[i] + below[i]) / 9;
        smoothSum += Math.abs(smooth);
        shift[slot + c] += smooth;
      }
    }
    if ((y + 1) % BLOCK === 0 || y + 1 === height) {
      const rows = (y % BLOCK) + 1;
      for (let n = 0; n < across; n++) {
        const area = Math.min(BLOCK, width - n * BLOCK) * rows;
        for (let c = 0; c < 3; c++) block = Math.max(block, Math.abs(shift[n * 3 + c]) / area);
      }
      shift.fill(0);
    }
    above = here;
    here = below;
  }
  const values = width * height * 3;
  return { pixel, mean: sum / values, smooth: smoothSum / values, block };
}

const pixelsOf = (canvas) => canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;

async function textOf(pdf, number) {
  const { items } = await (await pdf.getPage(number)).getTextContent();
  return items.map((item) => item.str ?? "").join("\n");
}

/**
 * Compares sampled pages of two open previews.
 * Returns { ok, reason, pages } where reason is "pages", "size", "text", "pixels" or "unreadable".
 */
export async function comparePages(before, after, numbers, strength, signal) {
  if (before.numPages !== after.numPages) return { ok: false, reason: "pages", pages: [] };
  return comparePairs(numbers.map((number) => ({ before, from: number, after, number })), strength, signal);
}

/** Compares page `from` of `before`, turned by `turn` degrees, with page `number` of `after`. */
export async function comparePairs(pairs, strength, signal) {
  if (!canReadPixels()) return { ok: false, reason: "unreadable", pages: [] };
  const limit = TOLERANCE[strength];
  const pages = [];
  for (const { before, from, turn = 0, after, number } of pairs) {
    signal?.throwIfAborted();
    const [one, two] = await Promise.all([before.getPage(from), after.getPage(number)]);
    if ((one.rotate + turn) % 360 !== two.rotate || one.view.some((value, i) => value !== two.view[i])) {
      return { ok: false, reason: "size", pages };
    }
    if ((await textOf(before, from)) !== (await textOf(after, number))) return { ok: false, reason: "text", pages };
    const x = await renderPage(before, from, CHECK_DPI, turn);
    const y = await renderPage(after, number, CHECK_DPI);
    const difference = measureDifference(pixelsOf(x), pixelsOf(y), x.width, x.height);
    pages.push({ number, ...difference });
    if (Object.keys(limit).some((key) => difference[key] > limit[key])) {
      return { ok: false, reason: "pixels", pages };
    }
  }
  return { ok: true, reason: null, pages };
}
