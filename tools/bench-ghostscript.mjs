// Compares Shrink with Ghostscript's /ebook preset on the same files.
// Usage: node tools/bench-ghostscript.mjs file.pdf...
// Difference: mean change per channel (0 to 255) against the original, drawn by Poppler at 100 dpi.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Engine, Strength } from "../web/src/engine.js";
import { extractText, renderPages, run, wasmPath, withTempDir, writeTemp } from "../tests/lib/tools.mjs";

const RUNS = 3;
const module = await WebAssembly.compile(await readFile(wasmPath));
const median = (values) => values.sort((a, b) => a - b)[values.length >> 1];
const mb = (bytes) => (bytes / 1e6).toFixed(2);

async function time(work) {
  const times = [];
  let result;
  for (let i = 0; i < RUNS; i++) {
    const started = performance.now();
    result = await work();
    times.push(performance.now() - started);
  }
  return { result, seconds: median(times) / 1000 };
}

function difference(before, after) {
  if (before.length !== after.length) return "pages differ";
  let worst = 0;
  before.forEach((page, k) => {
    let sum = 0;
    if (page.length !== after[k].length) sum = Infinity;
    else for (let i = 0; i < page.length; i++) sum += Math.abs(page[i] - after[k][i]);
    worst = Math.max(worst, sum / page.length);
  });
  return worst.toFixed(2);
}

console.log("| File | Tool | MB before | MB after | Seconds | Worst page difference | Same text |\n|---|---|---:|---:|---:|---:|---|");
for (const file of process.argv.slice(2)) {
  const input = await readFile(file);
  await withTempDir(async (dir) => {
    const before = await renderPages(file, dir, { dpi: 100, last: 10 });
    const text = await extractText(file);
    const tools = [
      ...["BITE", "DRAIN"].map((name) => [`PageFang ${name}`, async () => (await Engine.load(module)).shrink(input, Strength[name]).bytes ?? input]),
      ["Ghostscript /ebook", async () => {
        const out = path.join(dir, "gs.pdf");
        await run("gs", ["-q", "-dBATCH", "-dNOPAUSE", "-dSAFER", "-sDEVICE=pdfwrite", "-dPDFSETTINGS=/ebook", `-sOutputFile=${out}`, file]);
        return readFile(out);
      }],
    ];
    for (const [name, work] of tools) {
      const { result, seconds } = await time(work);
      const output = await writeTemp(dir, `${name.replace(/\W/g, "")}.pdf`, result);
      const after = await renderPages(output, dir, { dpi: 100, last: 10 });
      console.log(`| ${path.basename(file)} | ${name} | ${mb(input.length)} | ${mb(result.length)} | ${seconds.toFixed(2)} | ${difference(before, after)} | ${(await extractText(output)) === text ? "yes" : "no"} |`);
    }
  });
}
