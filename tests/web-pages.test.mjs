import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { test } from "node:test";
import { Feature } from "../web/src/engine.js";
import { PageList, everyPages, imageOutputs, lossWasAnnounced, lossesOf, parseLimit, parseRanges, photoName, splitOutputs } from "../web/src/pages.js";
import { feedbackDetails, issueUrl } from "../web/src/feedback.js";
import { crc32, zip } from "../web/src/zip.js";
import { withTempDir } from "./lib/tools.mjs";

test("Should_ReadRanges_When_TheyAreValid", () => {
  assert.deepEqual(parseRanges("1-3, 5; 2–2", 5), [[0, 1, 2], [4], [1]]);
  assert.deepEqual(parseRanges("  ", 5), []);
});

test("Should_RefuseRanges_When_TheyAreWrong", () => {
  for (const text of ["0", "6", "3-1", "1-", "a", "1.5", "-2", "1-99999999", Array(9999).fill("1-5").join()]) assert.equal(parseRanges(text, 5), null, text.slice(0, 20));
  for (const size of [0, -1, 1.5, NaN]) assert.equal(everyPages(5, size), null);
});

test("Should_ReadTheLimit_When_ItIsTyped", () => {
  assert.deepEqual([["5", "MB"], [" 4,5 ", "MB"], ["0.2", "MB"], ["200", "KB"]].map(([text, unit]) => parseLimit(text, unit)), [5e6, 4.5e6, 2e5, 2e5]);
  for (const text of ["", "0", "-1", "5 MB", "1e3", "1.2.3", "9999999"]) assert.equal(parseLimit(text, "MB"), null, text);
  assert.deepEqual([photoName("a/b.JPEG"), photoName("x.png", "-3")], ["a_b.pdf", "x-3.pdf"]);
});

test("Should_KeepTheOrder_When_PagesAreAdded", () => {
  const list = new PageList(2);
  list.move(0, 1);
  list.turn(new Set([0]));
  list.extend(4);
  assert.deepEqual(list.items.map(({ page, turn }) => [page, turn]), [[1, 0], [0, 90], [2, 0], [3, 0]]);
  assert.equal(list.past.length, 0);
});

test("Should_NameEveryPart_When_Splitting", () => {
  const names = (groups) => splitOutputs("a/b.PDF", groups).map(({ name }) => name);
  assert.deepEqual(names(everyPages(12, 5)), ["a_b-01-05.pdf", "a_b-06-10.pdf", "a_b-11-12.pdf"]);
  assert.deepEqual(names([[0], [0], [0, 4]]), ["a_b-1.pdf", "a_b-1 (2).pdf", "a_b-selection.pdf"]);
});

test("Should_NameEveryImage_When_PagesAreChosen", () => {
  assert.deepEqual(imageOutputs("a pdf.pdf", [9, 0, 9], "jpg"), [{ name: "a pdf-10.jpg", page: 9 }, { name: "a pdf-01.jpg", page: 0 }, { name: "a pdf-10 (2).jpg", page: 9 }]);
  assert.deepEqual(lossesOf("images", 0, false), ["loss.text"]);
});

test("Should_OpenAForm_When_GivingFeedback", async () => {
  const details = feedbackDetails({ version: "1.2.3", language: "pt-BR", tool: "split", code: "" });
  assert.equal(details, "PageFang 1.2.3 · pt-BR · split");
  for (const template of ["problem", "idea"]) {
    const url = new URL(issueUrl(template, details));
    assert.deepEqual([url.host, Object.fromEntries(url.searchParams)], ["github.com", { template: `${template}.yml`, details }]);
    assert.match(await readFile(new URL(`../.github/ISSUE_TEMPLATE/${template}.yml`, import.meta.url), "utf8"), /id: details/);
  }
});

test("Should_GoBackAndForth_When_PagesAreEdited", () => {
  const list = new PageList(4);
  const order = () => list.items.map(({ page }) => page).join("");
  list.move(0, 2);
  assert.equal(order(), "1203");
  list.shift(new Set([0, 3]), -1);
  assert.equal(order(), "1032");
  assert.equal(list.shift(new Set([1]), -1), false, "already first");
  list.turn(new Set([3]));
  assert.equal(list.items[2].turn, 90);
  list.remove(new Set([1]));
  assert.equal(order(), "032");
  assert.equal(list.trimmed, true);
  assert.equal(list.remove(new Set([0, 2, 3])), false, "one page must stay");
  for (let i = 0; i < 9; i++) list.undo();
  assert.equal(order(), "0123");
  assert.equal(list.changed, false);
  for (let i = 0; i < 9; i++) list.redo();
  assert.equal(order(), "032");
});

test("Should_CatchTheLoss_When_ItWasNotAnnounced", () => {
  const { FORMS, LAYERS, METADATA, OUTLINES, OUTPUT_INTENT, TAGS } = Feature;
  assert.equal(lossWasAnnounced("organize", OUTLINES | TAGS, TAGS, true), false);
  assert.equal(lossWasAnnounced("organize", TAGS, 0, false), false);
  assert.equal(lossWasAnnounced("organize", TAGS | FORMS, 0, true), true);
  assert.equal(lossWasAnnounced("split", LAYERS, 0, true), false);
  assert.equal(lossWasAnnounced("split", OUTPUT_INTENT, 0, true), false);
  assert.equal(lossWasAnnounced("merge", OUTPUT_INTENT | METADATA, 0, false), true);
  assert.deepEqual(lossesOf("merge", OUTPUT_INTENT | OUTLINES, true), ["loss.outlines", "loss.color", "loss.titles"]);
  assert.deepEqual(lossesOf("merge", METADATA | OUTLINES, false), ["loss.details", "loss.titles"]);
  assert.deepEqual(lossesOf("split", METADATA, true), ["loss.details"]);
  assert.equal(lossWasAnnounced("merge", OUTLINES, 0, false), false);
  assert.equal(lossWasAnnounced("merge", OUTLINES, 0, true), true);
  assert.equal(lossWasAnnounced("photos", METADATA, 0, false), false);
  assert.deepEqual(lossesOf("organize", TAGS | OUTLINES, false), []);
});

test("Should_OpenElsewhere_When_FilesAreZipped", async () => {
  const files = [["açaí 1.pdf", "one"], ["b.pdf", "two two"]].map(([name, text]) => {
    const bytes = new TextEncoder().encode(text);
    return { name, bytes, crc: crc32(bytes) };
  });
  await withTempDir(async (dir) => {
    await writeFile(`${dir}/x.zip`, Buffer.from(await zip(files).arrayBuffer()));
    const script = "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print([(n, z.read(n).decode()) for n in z.namelist()])";
    assert.equal(execFileSync("python3", ["-c", script, `${dir}/x.zip`], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } }).trim(), "[('açaí 1.pdf', 'one'), ('b.pdf', 'two two')]");
  });
});
