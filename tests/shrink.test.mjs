// Stage 2 contract: smaller files, same document, and images changed only when it is safe.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Engine, EngineError, Status, Strength } from "../web/src/engine.js";
import { draw, jpeg, jpegImage, makeFixtures, rawImage, simple, textPage } from "./lib/fixtures.mjs";
import { photo } from "./lib/pdf-builder.mjs";
import { run, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const module = await WebAssembly.compile(await readFile(wasmPath));
const shrink = async (bytes, strength, options) => (await Engine.load(module)).shrink(bytes, strength, options);

/** Image rows as Poppler lists them: { width, height, color, enc, object }. */
async function listImages(bytes) {
  return withTempDir(async (dir) => {
    const { stdout } = await run("pdfimages", ["-list", await writeTemp(dir, "x.pdf", bytes)]);
    return stdout.toString().trim().split("\n").slice(2).map((line) => {
      const [, , type, width, height, color, comp, bpc, enc, , object] = line.trim().split(/\s+/);
      return { type, width: +width, height: +height, color, comp: +comp, bpc: +bpc, enc, object };
    });
  });
}

/** Size of the only stored image, also when no page draws it. */
async function storedImage(bytes) {
  return withTempDir(async (dir) => {
    const { stdout } = await run("qpdf", ["--json=2", "--json-key=qpdf", await writeTemp(dir, "x.pdf", bytes)]);
    const objects = Object.values(JSON.parse(stdout.toString()).qpdf[1]);
    const { dict } = objects.find(({ stream }) => stream?.dict["/Subtype"] === "/Image").stream;
    return { width: dict["/Width"], height: dict["/Height"] };
  });
}

test("image rules", { concurrency: 8 }, async (t) => {
  const [rgb, gray, cmyk] = await Promise.all([jpeg("rgb", 1600, 2000, 21), jpeg("gray", 1600, 2000, 22), jpeg("cmyk", 1600, 2000, 23)]);
  // 288 x 360 points is 4 x 5 inches, so 150 dpi is 600 x 750 and 100 dpi is 400 x 500.
  const page = (image, extra = "") => (b) => ({ content: draw("Im", 288, 360), resources: `/XObject << /Im ${image(b)} 0 R >> ${extra}` });
  const document = (...pages) => simple({ pages }).bytes;
  const flat = Buffer.alloc(1600 * 2000 * 3, 255);
  for (let i = 0; i < 4000; i++) flat.fill(0, i * 2400, i * 2400 + 300);

  const cases = [
    ["Should_ResampleTo150Dpi_When_JpegIsTooSharp", document(page((b) => jpegImage(b, rgb, 1600, 2000, "/DeviceRGB"))), Strength.BITE, { width: 600, height: 750, color: "rgb", enc: "jpeg" }],
    ["Should_ResampleTo100Dpi_When_DrainIsChosen", document(page((b) => jpegImage(b, rgb, 1600, 2000, "/DeviceRGB"))), Strength.DRAIN, { width: 400, height: 500, color: "rgb", enc: "jpeg" }],
    ["Should_KeepOneComponent_When_JpegIsGray", document(page((b) => jpegImage(b, gray, 1600, 2000, "/DeviceGray"))), Strength.BITE, { width: 600, height: 750, color: "gray", comp: 1, enc: "jpeg" }],
    ["Should_ConvertToJpeg_When_FlateImageIsAPhoto", document(page((b) => rawImage(b, 1600, 2000, 3, { seed: 31 }))), Strength.BITE, { width: 600, height: 750, enc: "jpeg" }],
    ["Should_KeepIccProfile_When_ImageIsIccBased", document(page((b) => {
      const profile = b.stream("/N 3 /Alternate /DeviceRGB", "not a real profile");
      return rawImage(b, 1600, 2000, 3, { seed: 32, space: `[/ICCBased ${profile} 0 R]` });
    })), Strength.BITE, { width: 600, height: 750, color: "icc", enc: "jpeg" }],
    ["Should_KeepPixels_When_FlateImageIsLineArt", document(page((b) => b.stream("/Type /XObject /Subtype /Image /Width 1600 /Height 2000 /BitsPerComponent 8 /ColorSpace /DeviceRGB", flat, { deflate: true }))), Strength.DRAIN, { width: 1600, height: 2000, enc: "image" }],
    ["Should_LeaveAlone_When_JpegIsCmyk", document(page((b) => jpegImage(b, cmyk, 1600, 2000, "/DeviceCMYK"))), Strength.DRAIN, { width: 1600, height: 2000, color: "cmyk", enc: "jpeg" }],
    ["Should_LeaveAlone_When_DecodeIsPresent", document(page((b) => jpegImage(b, rgb, 1600, 2000, "/DeviceRGB", "/Decode [1 0 1 0 1 0]"))), Strength.DRAIN, { width: 1600, height: 2000 }],
    ["Should_LeaveAlone_When_ColorKeyMaskIsPresent", document(page((b) => rawImage(b, 1600, 2000, 3, { seed: 33, extra: "/Mask [0 0 0 0 0 0]" }))), Strength.DRAIN, { width: 1600, height: 2000, enc: "image" }],
    ["Should_LeaveAlone_When_MaskHasMatte", document(page((b) => {
      const mask = rawImage(b, 1600, 2000, 1, { seed: 34, extra: "/Matte [0 0 0]" });
      return rawImage(b, 1600, 2000, 3, { seed: 35, extra: `/SMask ${mask} 0 R` });
    })), Strength.DRAIN, { width: 1600, height: 2000, enc: "image" }],
    ["Should_LeaveAlone_When_ImageIsNeverDrawn", document((b) => ({ content: "", resources: `/XObject << /Im ${jpegImage(b, rgb, 1600, 2000, "/DeviceRGB")} 0 R >>` })), Strength.DRAIN, { width: 1600, height: 2000 }],
    ["Should_LeaveAlone_When_APatternAlsoUsesTheImage", document((b) => {
      const image = jpegImage(b, rgb, 1600, 2000, "/DeviceRGB");
      const names = b.add(`<< /Im ${image} 0 R >>`);
      const pattern = b.stream(`/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 900 900] /XStep 900 /YStep 900 /Resources << /XObject ${names} 0 R >>`, "q 900 0 0 900 0 0 cm /Im Do Q");
      return { content: `${draw("Im", 72, 90)} /Pattern cs /P0 scn 0 0 50 50 re f`, resources: `/XObject ${names} 0 R /Pattern << /P0 ${pattern} 0 R >>` };
    }), Strength.DRAIN, { width: 1600, height: 2000 }],
    ["Should_LeaveAlone_When_ContentStreamCannotBeRead", document((b) => ({ content: draw("Im", 288, 360), extra: "", resources: `/XObject << /Im ${jpegImage(b, rgb, 1600, 2000, "/DeviceRGB")} 0 R >>`, deflate: "broken" })), Strength.DRAIN, { width: 1600, height: 2000 }],
  ];
  // Marks the content stream with a filter the engine does not decode.
  cases.at(-1)[1] = Buffer.from(cases.at(-1)[1].toString("latin1").replace(/<<  \/Filter \/FlateDecode/, "<<  /Filter /LZWDecode  "), "latin1");

  await Promise.all(cases.map(([name, bytes, strength, expected]) =>
    t.test(name, async () => {
      const result = await shrink(bytes, strength);
      const output = result.bytes ?? bytes;
      const [image = await storedImage(output)] = await listImages(output);
      for (const [key, value] of Object.entries(expected)) assert.equal(image[key], value, key);
    }),
  ));

  await t.test("Should_UseLargestSize_When_ImageIsDrawnTwice", async () => {
    let shared;
    const at = (w, h) => (b) => ({ content: draw("Im", w, h), resources: `/XObject << /Im ${(shared ??= jpegImage(b, rgb, 1600, 2000, "/DeviceRGB"))} 0 R >>` });
    const { bytes } = await shrink(document(at(72, 90), at(288, 360)), Strength.BITE);
    const [image] = await listImages(bytes);
    assert.deepEqual([image.width, image.height], [600, 750]);
  });

  await t.test("Should_FollowNestedForms_When_MeasuringSize", async () => {
    const { bytes } = await shrink(document((b) => {
      const image = jpegImage(b, rgb, 1600, 2000, "/DeviceRGB");
      const inner = b.stream(`/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources << /XObject << /Im ${image} 0 R >> >>`, "/Im Do");
      const outer = b.stream(`/Type /XObject /Subtype /Form /BBox [0 0 2 2] /Matrix [0.5 0 0 0.5 0 0] /Resources << /XObject << /In ${inner} 0 R >> >>`, "q 2 0 0 2 0 0 cm /In Do Q");
      return { content: "q 288 0 0 360 57 100 cm /Out Do Q", resources: `/XObject << /Out ${outer} 0 R >>` };
    }), Strength.BITE);
    const [image] = await listImages(bytes);
    assert.deepEqual([image.width, image.height], [600, 750]);
  });

  await t.test("Should_MergeCopies_When_ImagesAreIdentical", async () => {
    const samples = photo(300, 300, 3, 40);
    const copy = (b) => b.stream("/Type /XObject /Subtype /Image /Width 300 /Height 300 /BitsPerComponent 8 /ColorSpace /DeviceRGB", samples, { deflate: true });
    const { bytes, tally } = await shrink(document(page(copy), page(copy), page(copy)), Strength.NIBBLE);
    assert.equal(tally.merged, 4, "two images and two identical content streams");
    assert.equal(new Set((await listImages(bytes)).map((image) => image.object)).size, 1);
  });
});

test("Should_NameTheMostChangedPage_When_OnePageHoldsTheImage", async () => {
  const picture = await jpeg("rgb", 1600, 2000, 50);
  const image = (b) => ({ content: draw("Im", 288, 360), resources: `/XObject << /Im ${jpegImage(b, picture, 1600, 2000, "/DeviceRGB")} 0 R >>` });
  const { tally } = await shrink(simple({ pages: [textPage(0), image, textPage(1)] }).bytes, Strength.BITE);
  assert.equal(tally.mostChangedPage, 2);
});

test("Should_Stop_When_FileIsSignedAndNotConfirmed", async () => {
  const signed = (await makeFixtures()).find(({ name }) => name === "signed");
  await assert.rejects(shrink(signed.bytes, Strength.NIBBLE), (error) => error instanceof EngineError && error.status === Status.SIGNED);
});

test("Should_ReturnNothing_When_FileIsAlreadyLean", async () => {
  const once = await shrink(simple({ pages: [textPage(0), textPage(1)] }).bytes, Strength.NIBBLE);
  const twice = await shrink(once.bytes, Strength.NIBBLE);
  assert.equal(twice.bytes, null);
});

test("Should_ReportEveryStep_When_Shrinking", async () => {
  const seen = [];
  await shrink(simple({ pages: [textPage(0), textPage(1)] }).bytes, Strength.BITE, { onProgress: (state) => seen.push(state) });
  assert.ok(seen.length > 0);
  assert.deepEqual(seen.map(({ done }) => done), seen.map((_, i) => i + 1));
  assert.equal(seen.at(-1).done, seen.at(-1).total);
});
