// Assembles the static site in dist/. Everything is served from our own origin.
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { changelogHtml, escape } from "./changelog.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const copy = (from, to) => cp(path.join(root, from), path.join(dist, to), { recursive: true });

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await copy("web", ".");

const { version } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const site = "https://pagefang.com/";
const template = await readFile(path.join(root, "web/index.html"), "utf8");
const changelogTemplate = await readFile(path.join(root, "changelog/page.html"), "utf8");
const [, policy] = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(template);

/** One static page per language, with the text already in place for slow networks and search engines. */
async function writePage({ lang, folder, locale }) {
  const messages = JSON.parse(await readFile(path.join(root, `i18n/${lang}.json`), "utf8"));
  const values = { ...messages, lang, locale, site, version, policy, url: site + folder, root: folder ? "../" : "", page: folder ? lang : "" };
  const lookup = (key) => {
    if (values[key] === undefined) throw new Error(`missing text ${key} in ${lang}`);
    return escape(values[key]);
  };
  const fill = (source) => source.replace(/\{\{([\w.]+)\}\}/g, (_, key) => lookup(key));
  const page = fill(template)
    .replace(/data-i18n-label="([\w.]+)"/g, (all, key) => `${all} aria-label="${lookup(key)}"`)
    .replace(/(data-i18n="([\w.]+)"[^>]*>)(?=<\/)/g, (_, tag, key) => tag + lookup(key));
  const changes = await readFile(path.join(root, lang === "en" ? "CHANGELOG.md" : `changelog/${lang}.md`), "utf8");
  const changelog = changelogTemplate.split("{{{changelog}}}").map(fill).join(changelogHtml(changes, lang))
    .replace(`hreflang="${lang}" aria-label`, `hreflang="${lang}" aria-current="page" aria-label`);
  await mkdir(path.join(dist, folder, "changelog"), { recursive: true });
  await writeFile(path.join(dist, folder, "index.html"), page);
  await writeFile(path.join(dist, folder, "changelog/index.html"), changelog);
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
  copy("build/pagefang.wasm", "pagefang.wasm"),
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

/** The offline copy: every file of the site except the share cards, which only other sites use. */
async function writeServiceWorker() {
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dist, path.join(entry.parentPath, entry.name)))
    .filter((name) => name !== "sw.js" && !name.startsWith("cards/"))
    .sort();
  const hash = createHash("sha256");
  for (const name of files) hash.update(name).update(await readFile(path.join(dist, name)));
  const urls = files.map((name) => `./${name.replace(/(^|\/)index\.html$/, "$1")}`);
  const source = await readFile(path.join(root, "web/sw.js"), "utf8");
  await writeFile(path.join(dist, "sw.js"), source
    .replace("{{version}}", hash.digest("hex").slice(0, 16))
    .replace('["{{files}}"]', JSON.stringify(urls)));
}
/** Repeats the page's policy as a header, which also binds the workers: they ignore the page's own tag. */
async function writeHeaders() {
  await writeFile(path.join(dist, "_headers"), `/*
  Content-Security-Policy: ${policy}; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
`);
}
await copy("LICENSE", "LICENSE");
await copy("THIRD-PARTY-LICENSES.md", "THIRD-PARTY-LICENSES.md");
await writeServiceWorker();
await writeHeaders();
console.log(`built ${dist}`);
