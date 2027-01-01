// Feeds damaged files to the engine: no crash, no hang, no runaway memory, no bad output accepted.
// Usage: node tests/fuzz.mjs [--seconds=30] [--seed=1] [--workers=4]
// Prints every failure with its seed, so `--seed` and `--only` repeat it.
import { readFile } from "node:fs/promises";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { Engine, EngineError, Status, Strength } from "../web/src/engine.js";
import { makeFixtures, simple, draw, jpeg, jpegImage, rawImage } from "./lib/fixtures.mjs";
import { asPhone, png, wideProfile } from "./lib/photos.mjs";
import { prng } from "./lib/pdf-builder.mjs";
import { qpdfCheck, run, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const option = (name, fallback) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const HANG_MS = 20_000;
const MEMORY_LIMIT = 1 << 30;
// One accepted output in this many is also judged by qpdf, which is much slower than the engine.
const JUDGE_EVERY = 20;
const WORDS = ["/Kids", "/Type", "/Page", "/Root", "/Size", "/Prev", "/Rect", "/Dest", "/Info", "/Next", " 0 R", "null", "true", "<<>>", "[[[[", "]]]]", "((((", ">>>>", "9999", "-999", "0000"];

/** Mostly same-length edits: they keep the xref table valid and reach deeper code. */
function mutate(seedBytes, random) {
  let bytes = Buffer.from(seedBytes);
  const at = (n) => Math.floor(random() * n);
  for (let edits = 1 + at(6); edits > 0 && bytes.length > 16; edits--) {
    const where = at(bytes.length);
    switch (at(8)) {
      case 0: bytes[where] = at(256); break;
      case 1: bytes[where] ^= 1 << at(8); break;
      case 2: {
        for (let i = where; i < bytes.length; i++) {
          if (bytes[i] >= 48 && bytes[i] <= 57) { bytes[i] = 48 + at(10); break; }
        }
        break;
      }
      case 3: bytes.write(WORDS[at(WORDS.length)], where, "latin1"); break;
      case 4: {
        const size = 1 + at(64);
        bytes.copyWithin(where, at(bytes.length), Math.min(bytes.length, at(bytes.length) + size));
        break;
      }
      case 5: bytes.fill(at(256), where, Math.min(bytes.length, where + at(32))); break;
      case 6: if (at(6) === 0) bytes = bytes.subarray(0, where); break;
      case 7: if (at(4) === 0) bytes = Buffer.concat([bytes.subarray(0, where), bytes.subarray(where + 1 + at(40))]); break;
    }
  }
  return bytes;
}

const JOBS = {
  roundTrip: (engine, bytes) => engine.roundTrip(bytes),
  nibble: (engine, bytes) => engine.shrink(bytes, Strength.NIBBLE, { allowSigned: true }),
  bite: (engine, bytes) => engine.shrink(bytes, Strength.BITE, { allowSigned: true }),
  drain: (engine, bytes) => engine.shrink(bytes, Strength.DRAIN, { allowSigned: true }),
  organize: (engine, bytes) => pagesJob(engine, [bytes], (all) => all.reverse().slice(0, Math.max(1, all.length - 1)), true),
  split: (engine, bytes) => pagesJob(engine, [bytes], (all) => all.slice(-1), false),
  merge: (engine, bytes) => pagesJob(engine, [bytes, bytes], (all) => all, false),
};
const photoJob = (engine, bytes) => {
  const page = engine.photo(bytes);
  engine.inspect(page);
  return { bytes: page };
};
const unlockJob = (engine, bytes) => {
  const open = engine.unlock(bytes);
  engine.inspect(open);
  return { bytes: open };
};
const pagesJob = (engine, inputs, choose, keep) => engine.combine(inputs, ({ reports, assemble }) => {
  const last = inputs.length - 1;
  return assemble(choose(Array.from({ length: reports[last].pages }, (_, page) => ({ source: last, page }))), { keep });
}, { allowSigned: true });

async function seeds() {
  const [rgb, gray] = await Promise.all([jpeg("rgb", 300, 400, 7), jpeg("gray", 300, 400, 8)]);
  const image = (add) => simple({ pages: [(b) => ({ content: draw("Im", 72, 96), resources: `/XObject << /Im ${add(b)} 0 R >>` })] }).bytes;
  const fixtures = (await makeFixtures()).filter(({ bytes }) => bytes.length > 0 && bytes.length < 300_000).map(({ name, bytes }) => ({ name, bytes }));
  const rich = (await makeFixtures()).find(({ name }) => name === "everything").bytes;
  const locked = await withTempDir(async (dir) => {
    const plain = await writeTemp(dir, "plain.pdf", rich);
    const kinds = { "locked-rc4": ["128", "--use-aes=n"], "locked-aes": ["128", "--use-aes=y"], "locked-aes-256": ["256"] };
    return Promise.all(Object.entries(kinds).map(async ([name, kind], i) => {
      await run("qpdf", ["--allow-weak-crypto", `--object-streams=${i === 0 ? "disable" : "generate"}`, plain, "--encrypt", "", "owner", ...kind, "--", `${dir}/${name}.pdf`]);
      return { name, job: "unlock", bytes: await readFile(`${dir}/${name}.pdf`) };
    }));
  });
  return [...fixtures, ...locked,
    { name: "small-jpeg", bytes: image((b) => jpegImage(b, rgb, 300, 400, "/DeviceRGB")) },
    { name: "small-gray-jpeg", bytes: image((b) => jpegImage(b, gray, 300, 400, "/DeviceGray")) },
    { name: "small-raw", bytes: image((b) => rawImage(b, 300, 400, 3, { seed: 3 })) },
    { name: "phone-photo", job: "photo", bytes: asPhone(rgb, { orientation: 6, profile: wideProfile() }) },
    { name: "png-palette", job: "photo", bytes: png({ width: 90, height: 70, kind: 3, depth: 4, sample: (x, y) => (x + y) % 16, chunks: [["PLTE", Array.from({ length: 48 }, (_, i) => i * 5)], ["tRNS", [0, 99]]] }) },
    { name: "png-alpha", job: "photo", bytes: png({ width: 70, height: 90, kind: 6, sample: (x, y, c) => (x * c + y) % 256 }) },
  ];
}

if (isMainThread) {
  const workers = Number(option("workers", "4"));
  const until = Date.now() + Number(option("seconds", "30")) * 1000;
  const only = option("only", "");
  let next = only ? Number(only) : Number(option("seed", "1")) * 1_000_000;
  const corpus = await seeds();
  const totals = { cases: 0, accepted: 0, judged: 0, refused: {}, peakMemoryMb: 0, slowestMs: 0 };
  const failures = [];
  await Promise.all(Array.from({ length: workers }, () => new Promise((resolve) => {
    let worker;
    let timer;
    let current;
    const stop = () => { clearTimeout(timer); worker.terminate(); resolve(); };
    const feed = () => {
      clearTimeout(timer);
      if (Date.now() > until || (only && totals.cases + failures.length > 0)) return stop();
      current = next++;
      worker.postMessage(current);
      timer = setTimeout(() => { failures.push(`${current} HANG`); worker.terminate(); start(); }, HANG_MS);
    };
    const start = () => {
      worker = new Worker(new URL(import.meta.url), { workerData: corpus });
      worker.on("message", (result) => {
        if (!result.ready) {
          totals.cases++;
          if (result.failure) failures.push(`${current} ${result.failure}`);
          else if (result.accepted) totals.accepted++;
          else totals.refused[result.status] = (totals.refused[result.status] ?? 0) + 1;
          totals.judged += result.judged ? 1 : 0;
          totals.peakMemoryMb = Math.max(totals.peakMemoryMb, Math.round(result.memory / 1e6));
          totals.slowestMs = Math.max(totals.slowestMs, Math.round(result.ms));
        }
        feed();
      });
      worker.on("error", (error) => { failures.push(`${current} WORKER ${error.message}`); start(); });
    };
    start();
  })));
  console.log(JSON.stringify(totals));
  for (const failure of failures.slice(0, 50)) console.log(failure);
  process.exitCode = failures.length > 0 ? 1 : 0;
} else {
  const module = await WebAssembly.compile(await readFile(wasmPath));
  const nameOf = (status) => Object.keys(Status).find((key) => Status[key] === status);
  const names = Object.keys(JOBS);
  parentPort.on("message", async (seed) => {
    const random = prng(seed);
    const source = workerData[Math.floor(random() * workerData.length)];
    const picked = names[Math.floor(random() * names.length)];
    const job = source.job ?? picked;
    const input = mutate(source.bytes, random);
    const label = `${source.name} ${job}`;
    const engine = await Engine.load(module);
    const started = performance.now();
    const result = { accepted: false, judged: false };
    let output;
    try {
      output = ({ photo: photoJob, unlock: unlockJob }[job] ?? JOBS[job])(engine, input).bytes;
      result.accepted = true;
    } catch (error) {
      if (error instanceof EngineError) result.status = nameOf(error.status);
      else result.failure = `TRAP ${label}: ${error.message}`;
    }
    result.ms = performance.now() - started;
    result.memory = engine.memoryBytes;
    if (engine.memoryBytes > MEMORY_LIMIT) result.failure = `MEMORY ${label}: ${engine.memoryBytes}`;
    // The engine compares its output with the source, so a mismatch here is a writer bug, not bad input.
    if (result.status === "VERIFY") result.failure = `VERIFY ${label}`;
    if (output && !result.failure && seed % JUDGE_EVERY === 0) {
      result.judged = true;
      await withTempDir(async (dir) => {
        const [before, after] = await Promise.all([
          qpdfCheck(await writeTemp(dir, "before.pdf", input)), qpdfCheck(await writeTemp(dir, "after.pdf", output)),
        ]);
        if (after && (!before || source.job === "photo")) result.failure = `QPDF ${label}: ${after.slice(0, 200).replaceAll("\n", " ")}`;
      });
    }
    parentPort.postMessage(result);
  });
  parentPort.postMessage({ ready: true });
}
