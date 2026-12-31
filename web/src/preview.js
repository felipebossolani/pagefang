// PDF.js, loaded only when a page must be shown or compared. Scripting is never loaded.
import { Strength } from "./engine.js";

const VENDOR = new URL("../vendor/pdfjs/", import.meta.url);
const MAX_PIXELS = 16_000_000;
const CHECK_DPI = 72;
const BLOCK = 8;

/**
 * Documented tolerance, in levels from 0 to 255.
 * `mean`: average difference over the page. `block`: largest shift of the average color of any
 * 8 x 8 block, which catches a small picture that turned black or moved.
 * Lossless still allows 2 levels per pixel, because some browsers add noise to canvas reads.
 */
export const TOLERANCE = Object.freeze({
  [Strength.NIBBLE]: { pixel: 2, mean: 2, block: 2 },
  [Strength.BITE]: { pixel: 255, mean: 4, block: 16 },
  [Strength.DRAIN]: { pixel: 255, mean: 5, block: 20 },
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

export async function renderPage(pdf, number, dpi) {
  const page = await pdf.getPage(number);
  const natural = page.getViewport({ scale: dpi / 72 });
  const shrink = Math.min(1, Math.sqrt(MAX_PIXELS / (natural.width * natural.height)));
  const viewport = page.getViewport({ scale: (dpi / 72) * shrink });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const canvasContext = canvas.getContext("2d", { willReadFrequently: true });
  await page.render({ canvas, canvasContext, viewport, background: "#ffffff" }).promise;
  page.cleanup();
  return canvas;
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
  let pixel = 0;
  let sum = 0;
  let block = 0;
  for (let top = 0; top < height; top += BLOCK) {
    for (let left = 0; left < width; left += BLOCK) {
      const right = Math.min(left + BLOCK, width);
      const bottom = Math.min(top + BLOCK, height);
      const shift = [0, 0, 0];
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          for (let c = 0; c < 3; c++) {
            const d = a[(y * width + x) * 4 + c] - b[(y * width + x) * 4 + c];
            shift[c] += d;
            sum += Math.abs(d);
            if (Math.abs(d) > pixel) pixel = Math.abs(d);
          }
        }
      }
      const area = (right - left) * (bottom - top);
      for (const total of shift) block = Math.max(block, Math.abs(total) / area);
    }
  }
  return { pixel, mean: sum / (width * height * 3), block };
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
  if (!canReadPixels()) return { ok: false, reason: "unreadable", pages: [] };
  const limit = TOLERANCE[strength];
  const pages = [];
  for (const number of numbers) {
    signal?.throwIfAborted();
    const [one, two] = await Promise.all([before.getPage(number), after.getPage(number)]);
    if (one.rotate !== two.rotate || one.view.some((value, i) => value !== two.view[i])) {
      return { ok: false, reason: "size", pages };
    }
    if ((await textOf(before, number)) !== (await textOf(after, number))) return { ok: false, reason: "text", pages };
    const x = await renderPage(before, number, CHECK_DPI);
    const y = await renderPage(after, number, CHECK_DPI);
    const difference = measureDifference(pixelsOf(x), pixelsOf(y), x.width, x.height);
    pages.push({ number, ...difference });
    if (difference.pixel > limit.pixel || difference.mean > limit.mean || difference.block > limit.block) {
      return { ok: false, reason: "pixels", pages };
    }
  }
  return { ok: true, reason: null, pages };
}
