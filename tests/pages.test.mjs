// Stage 3 contract: merge, split and organize move whole pages and lose nothing in silence.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Engine, EngineError, Feature, Status } from "../web/src/engine.js";
import { fitParts } from "../web/src/pages.js";
import { makeFixtures, rawImage, simple, textPage } from "./lib/fixtures.mjs";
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

/** Bookmarks as another program reads them: [depth, title, output page or null]. */
async function bookmarks(bytes) {
  const { get, root, pages } = await objects(bytes);
  const found = [];
  const walk = (ref, depth) => {
    for (let item = get(ref); item; item = get(item["/Next"])) {
      const at = pages.findIndex((page) => page.ref === item["/Dest"]?.[0]);
      found.push([depth, item["/Title"].replace(/^u:/, ""), at < 0 ? (item["/A"] ? get(item["/A"])["/S"] : null) : at]);
      if (item["/First"]) walk(item["/First"], depth + 1);
    }
  };
  if (root["/Outlines"]) walk(get(root["/Outlines"])["/First"], 0);
  return found;
}

/** Four pages, with every way a bookmark can point to one. */
const marked = (prefix) => simple({
  trailer: "/Info 1000 0 R",
  pages: range(4).map(textPage),
  extend: (b, kids) => {
    const [top, one, sub1, sub2, two, web, head] = range(7).map(() => b.reserve());
    b.set(top, `<< /Type /Outlines /First ${one} 0 R /Last ${head} 0 R /Count 4 >>`);
    b.set(one, `<< /Title (${prefix} one) /Parent ${top} 0 R /Next ${two} 0 R /First ${sub1} 0 R /Last ${sub2} 0 R /Count -2 /Dest [${kids[0]} 0 R /XYZ 0 700 null] /C [1 0 0] /F 2 >>`);
    b.set(sub1, `<< /Title (${prefix} named) /Parent ${one} 0 R /Next ${sub2} 0 R /Dest (intro) >>`);
    b.set(sub2, `<< /Title (${prefix} action) /Parent ${one} 0 R /Prev ${sub1} 0 R /A << /S /GoTo /D /old >> >>`);
    b.set(two, `<< /Title (${prefix} by number) /Parent ${top} 0 R /Prev ${one} 0 R /Next ${web} 0 R /Dest [3 /Fit] >>`);
    b.set(web, `<< /Title (${prefix} web) /Parent ${top} 0 R /Prev ${two} 0 R /Next ${head} 0 R /A << /S /URI /URI (https://example.com) >> >>`);
    b.set(head, `<< /Title (${prefix} \\376) /Parent ${top} 0 R /Prev ${web} 0 R >>`);
    return `/Outlines ${top} 0 R /Dests << /old << /D [${kids[2]} 0 R /Fit] >> >> /Names << /Dests << /Names [(intro) [${kids[1]} 0 R /FitH 300]] >> >>`;
  },
}).bytes;

/** The same file with a title and an author. */
const titled = (bytes, title) => {
  const text = bytes.toString("latin1");
  const at = text.lastIndexOf("xref\n0 ");
  const start = text.lastIndexOf("xref", text.lastIndexOf("startxref") - 1);
  const number = Number(/xref\n0 (\d+)/.exec(text.slice(start))[1]);
  const body = `${number} 0 obj\n<< /Title (${title}) /Author (Ana ${title}) >>\nendobj\n`;
  const table = text.slice(start, text.lastIndexOf("startxref"))
    .replace(`xref\n0 ${number}`, `xref\n0 ${number + 1}`)
    .replace("trailer", `${String(start).padStart(10, "0")} 00000 n \ntrailer`)
    .replace(`/Size ${number}`, `/Size ${number + 1}`).replace("/Info 1000 0 R", `/Info ${number} 0 R`);
  assert.ok(at > 0);
  return Buffer.from(`${text.slice(0, start)}${body}${table}startxref\n${start + body.length}\n%%EOF\n`, "latin1");
};

const titleOf = async (bytes) => withTempDir(async (dir) => {
  const { stdout } = await run("pdfinfo", [await writeTemp(dir, "x.pdf", bytes)]);
  return ["Title", "Author"].map((key) => new RegExp(`^${key}:\\s+(.*)$`, "m").exec(stdout.toString())?.[1]);
});

test("Should_KeepBookmarksAndTitle_When_FilesAreMerged", async () => {
  const inputs = [titled(marked("A"), "First"), titled(marked("B"), "Second"), bytesOf("text-only")];
  const picks = inputs.flatMap((_, source) => range(source === 2 ? 3 : 4).map((page) => ({ source, page })));
  const { bytes, report } = await combine(inputs, picks);
  const expected = (name, first) => [
    [0, `${name} one`, first], [1, `${name} named`, first + 1], [1, `${name} action`, first + 2],
    [0, `${name} by number`, first + 3], [0, `${name} web`, "/URI"], [0, `${name} \u00fe`, null],
  ];
  const found = await bookmarks(bytes);
  // qpdf shows the last title, which is not plain text, in its own way.
  assert.deepEqual(found.map(([depth, title, at]) => [depth, title.startsWith("b:") ? `${Buffer.from(title.slice(2), "hex").toString("latin1")}` : title, at]), [...expected("A", 0), ...expected("B", 4)]);
  assert.ok(report.flags & Feature.OUTLINES);
  assert.deepEqual(await titleOf(bytes), ["First", "Ana First"]);
  await assertSamePages(inputs, picks, bytes);
  const { get, root } = await objects(bytes);
  const top = get(root["/Outlines"]);
  const first = get(top["/First"]);
  assert.deepEqual([top["/Count"], first["/Count"], first["/C"], first["/F"], first["/Dest"].slice(1)], [8, -2, [1, 0, 0], 2, ["/XYZ", 0, 700, null]]);
});

test("Should_KeepOnlyItsBookmarks_When_ADocumentIsSplit", async () => {
  const source = titled(marked("A"), "Report");
  const parts = (await Engine.load(module)).combine([source], ({ assemble }) => range(4).map((page) => assemble([{ page }])));
  // A bookmark stays when it leads to the page, or holds one that does.
  assert.deepEqual(await Promise.all(parts.map(({ bytes }) => bookmarks(bytes))), [
    [[0, "A one", 0]], [[0, "A one", null], [1, "A named", 0]], [[0, "A one", null], [1, "A action", 0]], [[0, "A by number", 0]],
  ]);
  for (const { bytes } of parts) assert.deepEqual(await titleOf(bytes), ["Report", "Ana Report"]);
});

test("Should_NotHang_When_BookmarksGoInCircles", async () => {
  const source = simple({ pages: [textPage(0)], extend: (b, kids) => {
    const [top, one, two] = range(3).map(() => b.reserve());
    b.set(top, `<< /First ${one} 0 R >>`);
    b.set(one, `<< /Title (one) /Next ${two} 0 R /First ${one} 0 R /Dest [${kids[0]} 0 R /Fit] >>`);
    b.set(two, `<< /Title (two) /Next ${one} 0 R /First ${top} 0 R >>`);
    return `/Outlines ${top} 0 R`;
  } }).bytes;
  const { bytes } = await combine([source], [{ page: 0 }]);
  assert.deepEqual((await bookmarks(bytes)).map(([, title]) => title).slice(0, 2), ["one", "two"]);
});

test("Should_StayUnderTheLimit_When_SplittingBySize", async () => {
  const image = (seed) => (b) => ({ content: "q 300 0 0 300 50 100 cm /Im Do Q", resources: `/XObject << /Im ${rawImage(b, 60 + seed * 20, 100, 3, { seed })} 0 R >>` });
  const source = simple({ pages: range(9).map((i) => image(i + 1)) }).bytes;
  const cut = async (most) => (await Engine.load(module)).combine([source], ({ assemble }) => fitParts(9, most, source.length, (pages) => assemble(pages.map((page) => ({ page })))));
  const weigh = async (pages) => (await combine([source], pages.map((page) => ({ page })))).bytes.length;
  const limit = Math.round((await weigh([8])) * 1.5);
  const { parts } = await cut(limit);
  assert.deepEqual(parts.flatMap(({ pages }) => pages), range(9));
  assert.ok(parts.length > 1 && parts.length < 9);
  for (const [i, { pages, bytes }] of parts.entries()) {
    assert.ok(bytes.length <= limit);
    await assertSamePages([source], pages.map((page) => ({ page })), bytes);
    // One more page would not have fitted.
    if (i + 1 < parts.length) assert.ok((await weigh([...pages, pages.at(-1) + 1])) > limit);
  }
  const small = Math.round((await weigh([4])) * 1.01);
  const { tooBig } = await cut(small);
  assert.ok(tooBig.size > small && tooBig.page === 5, JSON.stringify(tooBig));
});
