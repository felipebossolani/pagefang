// External reference tools: qpdf and Poppler. They judge the engine's output.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const wasmPath = path.join(root, "build/pagefang.wasm");

const localBin = path.join(root, ".toolchain/bin");
const tool = (name) => (existsSync(path.join(localBin, name)) ? path.join(localBin, name) : name);

export function run(name, args, { timeout = 60_000 } = {}) {
  return new Promise((resolve) => {
    execFile(tool(name), args, { timeout, maxBuffer: 1 << 28, encoding: "buffer" }, (error, stdout, stderr) => {
      resolve({ code: error ? (error.code ?? -1) : 0, stdout, stderr: stderr.toString() });
    });
  });
}

export async function withTempDir(work) {
  const dir = await mkdtemp(path.join(tmpdir(), "pagefang-"));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Returns qpdf's complaints, or an empty string when the file is clean. */
export async function qpdfCheck(file) {
  const { code, stdout, stderr } = await run("qpdf", ["--check", file]);
  return code === 0 ? "" : `exit ${code}: ${stderr}${stdout}`;
}

export async function extractText(file) {
  const { stdout } = await run("pdftotext", ["-layout", file, "-"]);
  return stdout.toString("utf8");
}

/** Renders pages to raw PPM buffers, in page order. */
export async function renderPages(file, dir, { dpi = 50, last = 5 } = {}) {
  const prefix = `render-${path.basename(file)}-`;
  await run("pdftoppm", ["-r", String(dpi), "-l", String(last), file, path.join(dir, prefix)]);
  const names = (await readdir(dir)).filter((name) => name.startsWith(prefix)).sort();
  return Promise.all(names.map((name) => readFile(path.join(dir, name))));
}

/** Draws the first page as editable RGB pixels. `fill` and `map` return a changed copy. */
export async function raster(file, dir, dpi) {
  await run("pdftoppm", ["-r", String(dpi), "-singlefile", file, path.join(dir, "raster")]);
  const ppm = await readFile(path.join(dir, "raster.ppm"));
  const [width, height] = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.subarray(0, 40).toString("latin1")).slice(1).map(Number);
  const data = ppm.subarray(ppm.length - width * height * 3);
  const clamp = (value, size) => Math.min(Math.max(value, 0), size - 1);
  const at = (x, y, c) => data[(clamp(y, height) * width + clamp(x, width)) * 3 + c];
  const map = (change) => {
    const out = Buffer.alloc(data.length);
    for (let i = 0; i < out.length; i++) {
      const pixel = Math.floor(i / 3);
      out[i] = change(at, pixel % width, Math.floor(pixel / width), i % 3);
    }
    return { width, height, data: out };
  };
  const fill = (left, top, w, h, level) =>
    map((get, x, y, c) => (x >= left && x < left + w && y >= top && y < top + h ? level : get(x, y, c)));
  return { width, height, data, map, fill };
}

export async function writeTemp(dir, name, bytes) {
  const file = path.join(dir, name);
  await writeFile(file, bytes);
  return file;
}

/** Runs `work` over `items` with a fixed number of workers. */
export async function pool(items, size, work) {
  const queue = [...items.entries()];
  const results = new Array(items.length);
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) results[next[0]] = await work(next[1], next[0]);
    }),
  );
  return results;
}
