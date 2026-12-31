// Rewrites or shrinks a public corpus and judges every output with qpdf and Poppler.
// Usage: node tests/corpus.mjs [--shard=1/4] [--workers=3] [--strength=NIBBLE|BITE|DRAIN]
// Without a strength, files are only rewritten.
// Exits 1 when an accepted file lost anything. Refused files are listed, not hidden.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Engine, EngineError, Status, Strength } from "../web/src/engine.js";
import { extractText, pool, qpdfCheck, renderPages, root, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const option = (name, fallback) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const [shard, shards] = option("shard", "1/1").split("/").map(Number);
const workers = Number(option("workers", "3"));
const strength = Strength[option("strength", "")];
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

async function judge(name) {
  const bytes = await readFile(path.join(corpus, name));
  let result;
  try {
    const engine = await Engine.load(module);
    result = strength === undefined ? engine.roundTrip(bytes) : engine.shrink(bytes, strength, { allowSigned: true });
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
  if (outcome !== "OK" && outcome !== "LEAN") console.log(`${outcome}\t${path.basename(name)}\t${detail ?? ""}`);
}
process.exitCode = results.some((r) => ["TRAP", "LOST", "VERIFY"].includes(r.outcome)) ? 1 : 0;
