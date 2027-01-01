// Rewrites or shrinks a public corpus and judges every output with qpdf and Poppler.
// Usage: node tests/corpus.mjs [--shard=1/4] [--workers=3] [--strength=NIBBLE|BITE|DRAIN]
//        node tests/corpus.mjs [--shard=1/4] [--workers=3] --pages=organize|split|merge
// Without a strength, files are only rewritten. Organize reverses the pages, split takes the
// last one, and merge puts the file after a small fixture.
// Exits 1 when an accepted file lost anything. Refused files are listed, not hidden.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Engine, EngineError, Feature, Status, Strength } from "../web/src/engine.js";
import { simple, textPage } from "./lib/fixtures.mjs";
import { extractText, pool, qpdfCheck, renderPages, root, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const option = (name, fallback) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const [shard, shards] = option("shard", "1/1").split("/").map(Number);
const workers = Number(option("workers", "3"));
const strength = Strength[option("strength", "")];
const pagesMode = option("pages", "");
// Lossy strengths may move pixels a little; everything else must match exactly.
const tolerance = strength === Strength.BITE ? 3 : strength === Strength.DRAIN ? 4 : 0;

function pagesMatch(before, after) {
  if (before.length !== after.length) return false;
  return before.every((page, i) => {
    if (page.equals(after[i])) return true;
    if (tolerance === 0 || page.length !== after[i].length) return false;
    let sum = 0;
    for (let k = 0; k < page.length; k++) sum += Math.abs(page[k] - after[i][k]);
    return sum / page.length <= tolerance;
  });
}

const corpus = path.join(root, ".corpus");
const files = (await readdir(corpus, { recursive: true }))
  .filter((name) => name.toLowerCase().endsWith(".pdf"))
  .sort()
  .filter((_, i) => i % shards === shard - 1);
if (files.length === 0) throw new Error("no corpus files: run tools/fetch-corpus.sh");

const module = await WebAssembly.compile(await readFile(wasmPath));
const nameOf = (status) => Object.keys(Status).find((key) => Status[key] === status);

const cover = simple({ pages: [textPage(0)] }).bytes;

/** Moves whole pages and compares each one with the page it came from. */
async function judgePages(name) {
  const bytes = await readFile(path.join(corpus, name));
  let result;
  let picks;
  try {
    const engine = await Engine.load(module);
    result = engine.combine(pagesMode === "merge" ? [cover, await readable(bytes)] : [await readable(bytes)], ({ reports, assemble }) => {
      const all = Array.from({ length: reports.at(-1).pages }, (_, page) => page);
      picks = { organize: all.toReversed(), split: all.slice(-1), merge: all }[pagesMode];
      const own = picks.map((page) => ({ source: reports.length - 1, page }));
      return { ...assemble(pagesMode === "merge" ? [{ page: 0 }, ...own] : own, { keep: pagesMode === "organize" }), before: reports.at(-1).flags };
    }, { allowSigned: true });
  } catch (error) {
    if (!(error instanceof EngineError)) return { name, outcome: "TRAP", detail: error.message };
    return { name, outcome: nameOf(error.status) };
  }
  return withTempDir(async (dir) => {
    const source = await writeTemp(dir, "before.pdf", bytes);
    const target = await writeTemp(dir, "after.pdf", result.bytes);
    const [cleanAfter, textBefore, textAfter, before, rendered] = await Promise.all([
      qpdfCheck(target), extractText(source), extractText(target),
      renderPages(source, dir, { dpi: 36, last: 999 }), renderPages(target, dir, { dpi: 36, last: 999 }),
    ]);
    const skip = pagesMode === "merge" ? 1 : 0;
    const after = rendered.slice(skip);
    const [wordsBefore, wordsAfter] = [textBefore.split("\f"), textAfter.split("\f").slice(skip)];
    const problems = [];
    if (cleanAfter && !(await qpdfCheck(source))) problems.push(`qpdf: ${cleanAfter.slice(0, 300)}`);
    if (pagesMode === "organize" && result.report.flags !== result.before) problems.push("features differ");
    if (after.length !== picks.length) problems.push(`${after.length} of ${picks.length} pages rendered`);
    // The page says before the download that these are not carried: forms, and a merge's color profile.
    const disclosed = { split: Feature.FORMS, merge: Feature.FORMS | Feature.OUTPUT_INTENT }[pagesMode] & result.before;
    let shifted = false;
    picks.forEach((page, k) => {
      if (after[k] && !after[k].equals(before[page]) && disclosed) shifted = true;
      else if (after[k] && !after[k].equals(before[page])) problems.push(`pixels differ on page ${page + 1}`);
      if (wordsAfter[k] !== wordsBefore[page]) problems.push(`text differs on page ${page + 1}`);
    });
    return { name, outcome: problems.length ? "LOST" : shifted ? "DISCLOSED" : "OK", detail: problems.slice(0, 3).join("; "), rendered: before.length > 0 };
  });
}

/** The bytes the tools work with: protected files that need no password are opened first, as on the page. */
async function readable(bytes) {
  try {
    (await Engine.load(module)).inspect(bytes);
  } catch (error) {
    if (error instanceof EngineError && error.status === Status.ENCRYPTED) return (await Engine.load(module)).unlock(bytes);
  }
  return bytes;
}

async function judge(name) {
  if (pagesMode) return judgePages(name);
  const bytes = await readFile(path.join(corpus, name));
  let result;
  try {
    const engine = await Engine.load(module);
    result = strength === undefined ? engine.roundTrip(await readable(bytes)) : engine.shrink(await readable(bytes), strength, { allowSigned: true });
    if (result.bytes === null) return { name, outcome: "LEAN" };
  } catch (error) {
    if (!(error instanceof EngineError)) return { name, outcome: "TRAP", detail: error.message };
    return { name, outcome: nameOf(error.status) };
  }
  return withTempDir(async (dir) => {
    const source = await writeTemp(dir, "before.pdf", bytes);
    const target = await writeTemp(dir, "after.pdf", result.bytes);
    const [cleanAfter, textBefore, textAfter, before, after] = await Promise.all([
      qpdfCheck(target), extractText(source), extractText(target),
      renderPages(source, dir, { dpi: 36, last: 2 }), renderPages(target, dir, { dpi: 36, last: 2 }),
    ]);
    const problems = [];
    if (cleanAfter && !(await qpdfCheck(source))) problems.push(`qpdf: ${cleanAfter.slice(0, 300)}`);
    if (textBefore !== textAfter) problems.push("text differs");
    if (!pagesMatch(before, after)) problems.push("pixels differ");
    return { name, outcome: problems.length ? "LOST" : "OK", detail: problems.join("; "), rendered: before.length > 0 };
  });
}

const results = await pool(files, workers, judge);
const count = {};
for (const { outcome } of results) count[outcome] = (count[outcome] ?? 0) + 1;
const unrendered = results.filter((r) => r.outcome === "OK" && !r.rendered).length;
console.log(JSON.stringify({ shard, files: files.length, ...count, unrendered }));
for (const { name, outcome, detail } of results) {
  if (!["OK", "LEAN", "DISCLOSED"].includes(outcome)) console.log(`${outcome}\t${path.basename(name)}\t${detail ?? ""}`);
}
process.exitCode = results.some((r) => ["TRAP", "LOST", "VERIFY"].includes(r.outcome)) ? 1 : 0;
