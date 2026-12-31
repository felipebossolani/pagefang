// Stage 3 contract: merge, split and organize move whole pages and lose nothing in silence.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Engine, EngineError, Feature, Status } from "../web/src/engine.js";
import { makeFixtures, simple, textPage } from "./lib/fixtures.mjs";
import { extractText, qpdfCheck, renderPages, run, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const module = await WebAssembly.compile(await readFile(wasmPath));
const fixtures = await makeFixtures();
const bytesOf = (name) => fixtures.find((fixture) => fixture.name === name).bytes;
const range = (n) => Array.from({ length: n }, (_, i) => i);

const combine = async (inputs, picks, options = {}) =>
  (await Engine.load(module)).combine(inputs, ({ assemble }) => assemble(picks, options), { allowSigned: true });
const organize = (bytes, picks) => combine([bytes], picks, { keep: true });

/** Resolved objects of a file, as qpdf reads them. */
async function objects(bytes) {
  return withTempDir(async (dir) => {
    const { stdout } = await run("qpdf", ["--json=2", "--json-key=qpdf", "--json-stream-data=inline", await writeTemp(dir, "x.pdf", bytes)]);
    const all = JSON.parse(stdout.toString()).qpdf[1];
    const get = (value) => (typeof value === "string" && /^\d+ \d+ R$/.test(value) ? get(all[`obj:${value}`]?.value ?? all[`obj:${value}`]?.stream?.dict) : value);
    const root = get(all.trailer.value["/Root"]);
    const pages = get(get(root["/Pages"])["/Kids"]).map((ref) => ({ ref, ...get(ref) }));
    return { get, root, pages, text: Object.values(all).map((item) => JSON.stringify(item)).join("\n") };
  });
}

const pageTexts = async (file, count) => {
  const text = await extractText(file);
  const pages = text.split("\f").slice(0, count);
  assert.equal(pages.length, count);
  return pages;
};

/** Output page k must look and read exactly like the source page it came from. */
async function assertSamePages(sources, picks, output) {
  await withTempDir(async (dir) => {
    const target = await writeTemp(dir, "after.pdf", output);
    assert.equal(await qpdfCheck(target), "", "qpdf --check");
    const files = await Promise.all(sources.map((bytes, i) => writeTemp(dir, `source${i}.pdf`, bytes)));
    const before = await Promise.all(files.map((file) => renderPages(file, dir, { last: 99 })));
    const words = await Promise.all(files.map((file, i) => pageTexts(file, before[i].length)));
    const after = await renderPages(target, dir, { last: 999 });
    const wordsAfter = await pageTexts(target, after.length);
    assert.equal(after.length, picks.length, "page count");
    picks.forEach(({ source = 0, page, turn = 0 }, k) => {
      if (turn !== 0) return;
      assert.ok(after[k].equals(before[source][page]), `pixels differ on output page ${k + 1}`);
      assert.equal(wordsAfter[k], words[source][page], `text differs on output page ${k + 1}`);
    });
  });
}

const good = fixtures.filter(({ status }) => status === Status.OK);

test("every fixture", { concurrency: 8 }, async (t) => {
  await Promise.all(good.flatMap(({ name, bytes, pages, flags }) => [
    t.test(`Should_KeepEverything_When_PagesAreReversed_${name}`, async () => {
      const picks = range(pages).reverse().map((page) => ({ page }));
      const { bytes: output, report } = await organize(bytes, picks);
      assert.equal(report.flags, flags, "features");
      await assertSamePages([bytes], picks, output);
    }),
    t.test(`Should_KeepThePage_When_ItIsExtracted_${name}`, async () => {
      const picks = [{ page: pages - 1 }];
      const { bytes: output } = await combine([bytes], picks);
      await assertSamePages([bytes], picks, output);
    }),
  ]));
});

test("Should_KeepEveryPage_When_AllFixturesAreMerged", async () => {
  const sources = good.filter(({ flags }) => !(flags & Feature.LAYERS));
  const picks = sources.flatMap(({ pages }, source) => range(pages).map((page) => ({ source, page })));
  const inputs = sources.map(({ bytes }) => bytes);
  const { bytes, report } = await combine(inputs, picks);
  assert.equal(report.pages, picks.length);
  await assertSamePages(inputs, picks, bytes);
});

test("Should_KeepOrderAndRepeats_When_RangesOverlap", async () => {
  const inputs = [bytesOf("text-only"), bytesOf("rotated")];
  const picks = [{ source: 1, page: 3 }, { source: 0, page: 1 }, { source: 0, page: 1 }, { source: 1, page: 0 }];
  await assertSamePages(inputs, picks, (await combine(inputs, picks)).bytes);
});

test("Should_AddToTheOldRotation_When_PagesAreTurned", async () => {
  const { bytes } = await organize(bytesOf("inherited"), [{ page: 0, turn: 90 }, { page: 1, turn: 270 }, { page: 2 }]);
  const { pages } = await objects(bytes);
  // The first and last pages inherit 90 degrees; the second one sets 0 by itself.
  assert.deepEqual(pages.map((page) => page["/Rotate"]), [180, 270, 90]);
  assert.deepEqual(pages.map((page) => page["/CropBox"]), [[20, 20, 400, 570], [20, 20, 400, 570], undefined]);
  assert.deepEqual(pages[2]["/MediaBox"], [0, 0, 420, 595]);
});

test("Should_MoveBookmarksAndLabels_When_PagesAreReordered", async () => {
  const { bytes } = await organize(bytesOf("everything"), [{ page: 2 }, { page: 3 }, { page: 0 }, { page: 1 }]);
  const { get, root, pages } = await objects(bytes);
  const chapters = [];
  for (let item = get(get(root["/Outlines"])["/First"]); item; item = get(item["/Next"])) chapters.push(get(item["/Dest"])[0]);
  assert.deepEqual(chapters, [pages[2], pages[3], pages[0], pages[1]].map(({ ref }) => ref));
  // Pages were labelled i, ii, 1, 2.
  assert.deepEqual(root["/PageLabels"]["/Nums"], [0, { "/S": "/D", "/St": 1 }, 2, { "/S": "/r", "/St": 1 }]);
  assert.ok(root["/StructTreeRoot"], "tags");
});

test("Should_LeaveNoTrace_When_APageIsDeleted", async () => {
  const secret = simple({
    pages: [textPage(0), (b) => ({ content: "BT /F1 9 Tf (secret text) Tj ET", deflate: false, extra: `/Annots ${b.secret = b.reserve()} 0 R` }), textPage(2)],
    extend: (b, kids) => {
      const parent = b.reserve();
      const widget = b.add(`<< /Type /Annot /Subtype /Widget /Rect [0 0 9 9] /Parent ${parent} 0 R /P ${kids[1]} 0 R /MK << /CA (secret caption) >> >>`);
      b.set(parent, `<< /FT /Tx /T (salary) /V (secret value) /Kids [${widget} 0 R] >>`);
      const name = b.add(`<< /FT /Tx /T (name) /V (Ana) /Type /Annot /Subtype /Widget /Rect [0 0 9 9] /P ${kids[0]} 0 R >>`);
      const note = b.add("<< /Type /Annot /Subtype /Text /Rect [0 0 9 9] /Contents (secret note) >>");
      b.set(b.secret, `[${widget} 0 R ${note} 0 R]`);
      const tags = b.reserve();
      const element = b.add(`<< /Type /StructElem /S /P /P ${tags} 0 R /Pg ${kids[1]} 0 R /ActualText (secret tag) /K 0 >>`);
      b.set(tags, `<< /Type /StructTreeRoot /K [${element} 0 R] >>`);
      return `/AcroForm << /Fields [${parent} 0 R ${name} 0 R] >> /StructTreeRoot ${tags} 0 R /MarkInfo << /Marked true >> /OpenAction [${kids[1]} 0 R /Fit]`;
    },
  }).bytes;
  for (const keep of [true, false]) {
    const picks = [{ page: 0 }, { page: 2 }];
    const { bytes, report } = await combine([secret], picks, { keep });
    const { get, root, text } = await objects(bytes);
    assert.doesNotMatch(text, /secret/);
    assert.ok(!Buffer.from(bytes).includes("secret"));
    assert.equal(report.flags & Feature.TAGS, 0);
    if (keep) assert.equal(get(root["/AcroForm"])["/Fields"].length, 1);
    await assertSamePages([secret], picks, bytes);
  }
});

test("Should_NameTheSource_When_OneFileCannotBeOpened", async () => {
  await assert.rejects(combine([bytesOf("text-only"), bytesOf("encrypted-user")], [{ page: 0 }]),
    (error) => error instanceof EngineError && error.status === Status.ENCRYPTED && error.source === 1);
});

test("Should_Refuse_When_TwoFilesHaveLayers", async () => {
  await assert.rejects(combine([bytesOf("everything"), bytesOf("object-streams")], [{ page: 0 }, { source: 1, page: 0 }]),
    (error) => error instanceof EngineError && error.status === Status.UNSUPPORTED);
});

test("Should_Refuse_When_ThePageDoesNotExist", async () => {
  for (const picks of [[], [{ page: 3 }], [{ source: 1, page: 0 }], [{ page: 0, turn: 45 }]]) {
    await assert.rejects(combine([bytesOf("text-only")], picks), EngineError);
  }
});

test("Should_BuildManyFiles_When_ADocumentIsSplit", async () => {
  const bytes = bytesOf("everything");
  const parts = (await Engine.load(module)).combine([bytes], ({ assemble }) => range(4).map((page) => assemble([{ page }])));
  assert.equal(parts.length, 4);
  for (const [page, part] of parts.entries()) await assertSamePages([bytes], [{ page }], part.bytes);
});
