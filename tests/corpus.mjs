// Round-trips a public corpus and judges every output with qpdf and Poppler.
// Usage: node tests/corpus.mjs [--shard=1/4] [--workers=3]
// Exits 1 when an accepted file lost anything. Refused files are listed, not hidden.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Engine, EngineError, Status } from "../web/src/engine.js";
import { extractText, pool, qpdfCheck, renderPages, root, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const option = (name, fallback) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const [shard, shards] = option("shard", "1/1").split("/").map(Number);
const workers = Number(option("workers", "3"));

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
    result = (await Engine.load(module)).roundTrip(bytes);
  } catch (error) {
    if (!(error instanceof EngineError)) return { name, outcome: "TRAP", detail: error.message };
    return { name, outcome: nameOf(error.status) };
  }
  return withTempDir(async (dir) => {
    const source = await writeTemp(dir, "before.pdf", bytes);
    const target = await writeTemp(dir, "after.pdf", result.bytes);
    const [cleanBefore, cleanAfter, textBefore, textAfter, before, after] = await Promise.all([
      qpdfCheck(source), qpdfCheck(target), extractText(source), extractText(target),
      renderPages(source, dir, { dpi: 36, last: 2 }), renderPages(target, dir, { dpi: 36, last: 2 }),
    ]);
    const problems = [];
    if (cleanAfter && !cleanBefore) problems.push(`qpdf: ${cleanAfter.slice(0, 300)}`);
    if (textBefore !== textAfter) problems.push("text differs");
    if (before.length !== after.length || before.some((page, i) => !page.equals(after[i]))) problems.push("pixels differ");
    return { name, outcome: problems.length ? "LOST" : "OK", detail: problems.join("; "), rendered: before.length > 0 };
  });
}

const results = await pool(files, workers, judge);
const count = {};
for (const { outcome } of results) count[outcome] = (count[outcome] ?? 0) + 1;
const unrendered = results.filter((r) => r.outcome === "OK" && !r.rendered).length;
console.log(JSON.stringify({ shard, files: files.length, ...count, unrendered }));
for (const { name, outcome, detail } of results) {
  if (outcome !== "OK") console.log(`${outcome}\t${path.basename(name)}\t${detail ?? ""}`);
}
process.exitCode = results.some((r) => ["TRAP", "LOST", "VERIFY"].includes(r.outcome)) ? 1 : 0;
