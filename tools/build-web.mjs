// Assembles the static site in dist/. Everything is served from our own origin.
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const copy = (from, to) => cp(path.join(root, from), path.join(dist, to), { recursive: true });

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await copy("web", ".");
await Promise.all([
  copy("i18n", "i18n"),
  copy("build/vampdf.wasm", "vampdf.wasm"),
  copy("node_modules/pdfjs-dist/build/pdf.min.mjs", "vendor/pdfjs/pdf.min.mjs"),
  copy("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs"),
  copy("node_modules/pdfjs-dist/LICENSE", "vendor/pdfjs/LICENSE"),
  copy("node_modules/pdfjs-dist/cmaps", "vendor/pdfjs/cmaps"),
  copy("node_modules/pdfjs-dist/standard_fonts", "vendor/pdfjs/standard_fonts"),
  copy("node_modules/pdfjs-dist/iccs", "vendor/pdfjs/iccs"),
  // The JavaScript sandbox (quickjs) is left out on purpose: PDF scripts never run.
  ...["jbig2.wasm", "jbig2_nowasm_fallback.js", "openjpeg.wasm", "openjpeg_nowasm_fallback.js", "qcms_bg.wasm",
    "LICENSE_JBIG2", "LICENSE_OPENJPEG", "LICENSE_QCMS", "LICENSE_PDFJS_JBIG2", "LICENSE_PDFJS_OPENJPEG", "LICENSE_PDFJS_QCMS",
  ].map((name) => copy(`node_modules/pdfjs-dist/wasm/${name}`, `vendor/pdfjs/wasm/${name}`)),
]);
console.log(`built ${dist}`);
