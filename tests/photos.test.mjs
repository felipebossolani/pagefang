// Photos become pages: same picture, upright, and without what the camera wrote about the person.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { Engine, EngineError, Status, isPhoto } from "../web/src/engine.js";
import { jpeg } from "./lib/fixtures.mjs";
import { asPhone, png, wideProfile } from "./lib/photos.mjs";
import { qpdfCheck, run, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const module = await WebAssembly.compile(await readFile(wasmPath));
const engine = () => Engine.load(module);
const [rgb, gray, cmyk] = await Promise.all([jpeg("rgb", 120, 80, 3), jpeg("gray", 120, 80, 4), jpeg("cmyk", 120, 80, 5)]);

/** A PPM or PGM file as { width, height, at(x, y) }. */
function bitmap(data) {
  const [header, kind, width, height] = /^P([56])\s+(\d+)\s+(\d+)\s+255\s/.exec(data.subarray(0, 40).toString("latin1"));
  const channels = kind === "5" ? 1 : 3;
  const at = (x, y) => [0, 1, 2].map((c) => data[header.length + (y * width + x) * channels + (c % channels)]);
  return { width: Number(width), height: Number(height), at };
}

/** `page`: drawn at one pixel per photo pixel. `stored`: the exact pixels inside the PDF. */
async function look(bytes) {
  return withTempDir(async (dir) => {
    const file = await writeTemp(dir, "x.pdf", bytes);
    assert.equal(await qpdfCheck(file), "");
    await run("pdftoppm", ["-r", "72", "-singlefile", file, `${dir}/page`]);
    await run("pdfimages", [file, `${dir}/image`]);
    const name = (await readdir(dir)).find((each) => each.startsWith("image"));
    return { page: bitmap(await readFile(`${dir}/page.ppm`)), stored: bitmap(await readFile(`${dir}/${name}`)) };
  });
}

// Where each pixel of the upright picture is stored, from the EXIF standard.
const STORED = {
  1: (x, y) => [x, y], 2: (x, y, w) => [w - 1 - x, y], 3: (x, y, w, h) => [w - 1 - x, h - 1 - y], 4: (x, y, w, h) => [x, h - 1 - y],
  5: (x, y) => [y, x], 6: (x, y, w, h) => [y, h - 1 - x], 7: (x, y, w, h) => [w - 1 - y, h - 1 - x], 8: (x, y, w) => [w - 1 - y, x],
};

test("Should_StandUpright_When_ThePhoneWasTurned", async () => {
  const { page: plain } = await look((await engine()).photo(rgb));
  assert.deepEqual([plain.width, plain.height], [120, 80]);
  for (const [orientation, stored] of Object.entries(STORED)) {
    const { page } = await look((await engine()).photo(asPhone(rgb, { orientation: Number(orientation), little: orientation % 2 === 0 })));
    assert.deepEqual([page.width, page.height], orientation >= 5 ? [80, 120] : [120, 80], orientation);
    let worst = 0;
    for (let y = 2; y < page.height - 2; y += 7) {
      for (let x = 2; x < page.width - 2; x += 7) {
        const expected = plain.at(...stored(x, y, 120, 80));
        page.at(x, y).forEach((value, c) => { worst = Math.max(worst, Math.abs(value - expected[c])); });
      }
    }
    // Poppler can place a mirrored picture one pixel aside, which moves the grain. A wrong turn gives over 100.
    assert.ok(worst <= 14, `orientation ${orientation}: ${worst}`);
  }
});

test("Should_LeaveOutPrivateData_When_ThePhotoHasIt", async () => {
  const photo = asPhone(rgb, { orientation: 6, profile: wideProfile() });
  assert.ok(photo.includes("Secret"));
  const bytes = Buffer.from((await engine()).photo(photo));
  assert.ok(!bytes.includes("Secret") && !bytes.includes("Exif"));
  // The picture itself is the same, from the first table to the end.
  const tables = rgb.indexOf(Buffer.from([0xff, 0xdb]));
  assert.ok(bytes.includes(rgb.subarray(tables)));
  assert.ok(bytes.includes("/ICCBased") && bytes.includes(wideProfile()));
});

test("Should_StayGray_When_ThePhotoIsGray", async () => {
  const bytes = Buffer.from((await engine()).photo(gray));
  // Ghostscript, which makes this photo, may add a gray profile.
  assert.ok(bytes.includes("/DeviceGray") || bytes.includes("/N 1/"));
  await look(bytes);
});

const ramp = (top) => (x, y, c) => (x * 7 + y * 13 + c * 50) % (top + 1);
const palette = Array.from({ length: 16 }, (_, i) => [i * 16, 255 - i * 9, (i * 77) % 256]);
const onWhite = (value, alpha) => Math.round((value * alpha + 255 * (255 - alpha)) / 255);
const byte = (value, top) => Math.round((value * 255) / top);

for (const [name, options, expected] of [
  ["Gray1", { kind: 0, depth: 1, sample: ramp(1) }, (x, y) => Array(3).fill(ramp(1)(x, y, 0) * 255)],
  ["Gray4", { kind: 0, depth: 4, sample: ramp(15) }, (x, y) => Array(3).fill(ramp(15)(x, y, 0) * 17)],
  ["Gray8", { kind: 0, sample: ramp(255) }, (x, y) => Array(3).fill(ramp(255)(x, y, 0))],
  ["Color8", { kind: 2, sample: ramp(255) }, (x, y) => [0, 1, 2].map((c) => ramp(255)(x, y, c))],
  ["Color16", { kind: 2, depth: 16, sample: (x, y, c) => ramp(255)(x, y, c) * 257 }, (x, y) => [0, 1, 2].map((c) => ramp(255)(x, y, c))],
  ["Palette4", { kind: 3, depth: 4, sample: ramp(15), chunks: [["PLTE", palette.flat()], ["tRNS", [0, 128]]] }, (x, y) => {
    const i = ramp(15)(x, y, 0);
    return palette[i].map((value) => onWhite(value, [0, 128][i] ?? 255));
  }],
  ["GrayAlpha8", { kind: 4, sample: ramp(255) }, (x, y) => Array(3).fill(onWhite(ramp(255)(x, y, 0), ramp(255)(x, y, 1)))],
  ["ColorAlpha8", { kind: 6, sample: ramp(255) }, (x, y) => [0, 1, 2].map((c) => onWhite(ramp(255)(x, y, c), ramp(255)(x, y, 3)))],
  ["ColorKey8", { kind: 2, sample: (x, y, c) => (x % 2 ? 10 * (c + 1) : byte(ramp(15)(x, y, c), 15)), chunks: [["tRNS", [0, 10, 0, 20, 0, 30]]] },
    (x, y) => [0, 1, 2].map((c) => (x % 2 ? 255 : byte(ramp(15)(x, y, c), 15)))],
]) {
  test(`Should_KeepEveryPixel_When_PngIs${name}`, async () => {
    const [width, height] = [37, 41];
    const photo = png({ width, height, ...options });
    assert.ok(isPhoto(photo));
    const { stored } = await look((await engine()).photo(photo));
    assert.deepEqual([stored.width, stored.height], [width, height]);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) assert.deepEqual(stored.at(x, y), expected(x, y), `${x},${y}`);
  });
}

test("Should_Refuse_When_ThePhotoCannotBeTrusted", async () => {
  const plain = { width: 9, height: 9, kind: 2, sample: ramp(255) };
  const cut = (bytes) => bytes.subarray(0, Math.floor(bytes.length * 0.7));
  const cases = { cmyk, truncatedJpeg: cut(rgb), truncatedPng: cut(png(plain)), interlaced: png({ ...plain, interlace: 1 }), noPalette: png({ ...plain, kind: 3 }), text: Buffer.from("hello") };
  for (const [name, bytes] of Object.entries(cases)) {
    await assert.rejects(async () => (await engine()).photo(bytes), (error) => error instanceof EngineError && error.status === Status.PHOTO, name);
  }
});

test("Should_FitA4_When_ThePhotoIsLarge", async () => {
  const size = (bytes) => /MediaBox\[0 0 ([\d.]+) ([\d.]+)\]/.exec(Buffer.from(bytes).toString("latin1")).slice(1).map(Number);
  const wide = png({ width: 2400, height: 1200, kind: 0, sample: () => 200 });
  const tall = png({ width: 1000, height: 1400, kind: 0, sample: () => 200 });
  assert.deepEqual(size((await engine()).photo(wide)), [841.89, 420.94]);
  assert.deepEqual(size((await engine()).photo(tall)), [595.28, 833.39]);
});
