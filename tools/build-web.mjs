// Assembles the static site in dist/. Everything is served from our own origin.
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const copy = (from, to) => cp(path.join(root, from), path.join(dist, to), { recursive: true });

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await copy("web", ".");

const site = "https://felipebossolani.github.io/pdfang/";
const template = await readFile(path.join(root, "web/index.html"), "utf8");
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** One static page per language, with the text already in place for slow networks and search engines. */
async function writePage({ lang, folder, locale }) {
  const messages = JSON.parse(await readFile(path.join(root, `i18n/${lang}.json`), "utf8"));
  const values = { ...messages, lang, locale, site, url: site + folder, root: folder ? "../" : "", page: folder ? lang : "" };
  const lookup = (key) => {
    if (values[key] === undefined) throw new Error(`missing text ${key} in ${lang}`);
    return escape(values[key]);
  };
  const page = template
    .replace(/\{\{([\w.]+)\}\}/g, (_, key) => lookup(key))
    .replace(/data-i18n-label="([\w.]+)"/g, (all, key) => `${all} aria-label="${lookup(key)}"`)
    .replace(/(data-i18n="([\w.]+)"[^>]*>)(?=<\/)/g, (_, tag, key) => tag + lookup(key));
  await mkdir(path.join(dist, folder), { recursive: true });
  await writeFile(path.join(dist, folder, "index.html"), page);
}
await Promise.all([
  { lang: "en", folder: "", locale: "en_US" },
  { lang: "pt-BR", folder: "pt-br/", locale: "pt_BR" },
  { lang: "es", folder: "es/", locale: "es_ES" },
].map(writePage));
await Promise.all([
  copy("i18n", "i18n"),
  copy("node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2", "fonts/archivo.woff2"),
  copy("node_modules/@fontsource-variable/archivo/LICENSE", "fonts/LICENSE"),
  copy("build/pdfang.wasm", "pdfang.wasm"),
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
