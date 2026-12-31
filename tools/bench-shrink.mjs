// Times Shrink on generated 300 dpi A4 scans. Usage: node tools/bench-shrink.mjs [pages]
import { readFile } from "node:fs/promises";
import { Engine, Strength } from "../web/src/engine.js";
import { draw, jpeg, jpegImage, simple } from "../tests/lib/fixtures.mjs";
import { wasmPath } from "../tests/lib/tools.mjs";

const pages = Number(process.argv[2] ?? 4);
const module = await WebAssembly.compile(await readFile(wasmPath));
const scan = await jpeg("rgb", 2480, 3508, 5);
// A trailing comment makes each page's image unique, so none are merged.
const unique = (i) => Buffer.concat([scan, Buffer.from(`\n${i}`)]);
const input = simple({
  pages: Array.from({ length: pages }, (_, i) => (b) => ({
    content: draw("Im", 595, 842),
    resources: `/XObject << /Im ${jpegImage(b, unique(i), 2480, 3508, "/DeviceRGB")} 0 R >>`,
  })),
}).bytes;

const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
for (const [name, strength] of Object.entries(Strength)) {
  const engine = await Engine.load(module);
  const steps = [];
  let last = performance.now();
  const started = last;
  const { bytes } = engine.shrink(input, strength, {
    onProgress: () => {
      const now = performance.now();
      steps.push(now - last);
      last = now;
    },
  });
  const total = performance.now() - started;
  console.log(
    `${name}: ${mb(input.length)} -> ${bytes ? mb(bytes.length) : "already lean"}, ${total.toFixed(0)} ms, ` +
      `slowest step ${Math.max(...steps).toFixed(0)} ms, finish ${(performance.now() - last).toFixed(0)} ms, memory ${mb(engine.memoryBytes)}`,
  );
}
