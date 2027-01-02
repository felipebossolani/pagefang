// Assembles the static site in dist/. Everything is served from our own origin.
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { articleHtml, articleTitle, changelogHtml, escape } from "./markdown.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const copy = (from, to) => cp(path.join(root, from), path.join(dist, to), { recursive: true });

await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "v"), { recursive: true });

// Scripts, styles and texts live in a folder named after their content. A page always gets the exact
// files it was built with, even when a visitor's offline copy still holds an older version of the site.
await Promise.all([
  copy("web/src", "v/next/src"),
  copy("web/styles.css", "v/next/styles.css"),
  copy("i18n", "v/next/i18n"),
  copy("node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2", "v/next/fonts/archivo.woff2"),
  copy("node_modules/@fontsource-variable/archivo/LICENSE", "v/next/fonts/LICENSE"),
  copy("build/pagefang.wasm", "v/next/pagefang.wasm"),
  copy("node_modules/pdfjs-dist/build/pdf.min.mjs", "v/next/vendor/pdfjs/pdf.min.mjs"),
  copy("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "v/next/vendor/pdfjs/pdf.worker.min.mjs"),
  copy("node_modules/pdfjs-dist/LICENSE", "v/next/vendor/pdfjs/LICENSE"),
  copy("node_modules/pdfjs-dist/cmaps", "v/next/vendor/pdfjs/cmaps"),
  copy("node_modules/pdfjs-dist/standard_fonts", "v/next/vendor/pdfjs/standard_fonts"),
  copy("node_modules/pdfjs-dist/iccs", "v/next/vendor/pdfjs/iccs"),
  // The JavaScript sandbox (quickjs) is left out on purpose: PDF scripts never run.
  ...["jbig2.wasm", "jbig2_nowasm_fallback.js", "openjpeg.wasm", "openjpeg_nowasm_fallback.js", "qcms_bg.wasm",
    "LICENSE_JBIG2", "LICENSE_OPENJPEG", "LICENSE_QCMS", "LICENSE_PDFJS_JBIG2", "LICENSE_PDFJS_OPENJPEG", "LICENSE_PDFJS_QCMS",
  ].map((name) => copy(`node_modules/pdfjs-dist/wasm/${name}`, `v/next/vendor/pdfjs/wasm/${name}`)),
  ...["cards", "icons", "icon.svg", "manifest.webmanifest"].map((name) => copy(`web/${name}`, name)),
  copy("LICENSE", "LICENSE"),
  copy("THIRD-PARTY-LICENSES.md", "THIRD-PARTY-LICENSES.md"),
]);

/** Every file under a folder of dist/, with a fingerprint of all names and contents. */
async function fingerprint(folder, keep = () => true) {
  const base = path.join(dist, folder);
  const files = (await readdir(base, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(base, path.join(entry.parentPath, entry.name)))
    .filter(keep)
    .sort();
  const hash = createHash("sha256");
  for (const name of files) hash.update(name).update(await readFile(path.join(base, name)));
  return { files, id: hash.digest("hex").slice(0, 16) };
}
const assets = `v/${(await fingerprint("v/next")).id}/`;
await rename(path.join(dist, "v/next"), path.join(dist, assets));

const { version } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const site = "https://pagefang.com/";
const repository = "https://github.com/felipebossolani/pagefang";
const LANGUAGES = [{ lang: "en", locale: "en_US" }, { lang: "pt-BR", locale: "pt_BR" }, { lang: "es", locale: "es_ES" }];
const TOOLS = ["shrink", "merge", "split", "organize", "photos", "images"];
// The day each article was last checked against the product.
const ARTICLES = { upload: "2027-01-01", ghostscript: "2027-01-01", losses: "2027-01-01" };

const read = (name) => readFile(path.join(root, name), "utf8");
const [appPage, articlePage] = await Promise.all([read("web/index.html"), read("articles/page.html")]);
const [, policy] = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(appPage);
const [jaw] = /<svg class="jaw"[^]*?<\/svg>/.exec(appPage);
const [siteMap] = /<nav class="site-map"[^]*?<\/nav>/.exec(appPage);
const texts = Object.fromEntries(await Promise.all(LANGUAGES.map(async ({ lang }) => [lang, JSON.parse(await read(`i18n/${lang}.json`))])));
const changelogs = (await Promise.all(LANGUAGES.map(async ({ lang }) => {
  const markdown = await read(lang === "en" ? "CHANGELOG.md" : `changelog/${lang}.md`);
  return `<div data-changelog lang="${lang}" hidden>${changelogHtml(markdown, lang)}</div>`;
}))).join("\n        ");

const data = (value) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...value }).replaceAll("<", "\\u003c")}</script>`;
const appData = (messages, url, lang) => data({
  "@type": "WebApplication",
  name: "PageFang PDF", url, description: messages["meta.description"], inLanguage: lang, softwareVersion: version,
  applicationCategory: "UtilitiesApplication", operatingSystem: "Any", browserRequirements: "JavaScript, WebAssembly",
  isAccessibleForFree: true, offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
  featureList: TOOLS.map((tool) => messages[`guide.${tool}.description`]),
  license: "https://opensource.org/license/mit", sameAs: repository, image: `${site}icons/icon-512.png`,
});
const articleData = (messages, url, lang, name, headline) => data({
  "@type": "Article", headline, url, description: messages[`article.${name}.description`], inLanguage: lang,
  datePublished: "2027-01-01", dateModified: ARTICLES[name], image: `${site}cards/${lang}.png?v=2`,
  publisher: { "@type": "Organization", name: "PageFang", url: site, logo: `${site}icons/icon-512.png` },
});
const alternates = (key) => [...LANGUAGES, { lang: "x-default" }]
  .map(({ lang }) => `<link rel="alternate" hreflang="${lang}" href="${site}${(texts[lang] ?? texts.en)[key]}">`).join("\n    ");

/** Fills a template in one language, so that slow networks and search engines get the text at once. */
async function writePage(template, { lang, locale }, key, values, html) {
  const folder = texts[lang][key];
  const all = { ...texts[lang], lang, locale, site, version, policy, url: site + folder, root: "../".repeat(folder.split("/").length - 1), ...values };
  all.assets = all.root + assets;
  const lookup = (name) => {
    if (all[name] === undefined) throw new Error(`missing text ${name} in ${lang}`);
    return escape(all[name]);
  };
  const page = template
    .replace(/\{\{\{(\w+)\}\}\}/g, (_, name) => html[name])
    .replace(/\{\{([\w.]+)\}\}/g, (_, name) => lookup(name))
    .replace(/data-i18n-label="([\w.]+)"/g, (attribute, name) => `${attribute} aria-label="${lookup(name)}"`)
    .replace(/data-i18n-placeholder="([\w.]+)"/g, (attribute, name) => `${attribute} placeholder="${lookup(name)}"`)
    .replace(/data-i18n-href="([\w.]+)"/g, (attribute, name) => `${attribute} href="${all.root}${lookup(name) || "./"}"`)
    .replace(/(data-i18n="([\w.]+)"[^>]*>)(?=<\/)/g, (_, tag, name) => tag + lookup(name));
  await mkdir(path.join(dist, folder), { recursive: true });
  await writeFile(path.join(dist, folder, "index.html"), page);
}

await Promise.all(LANGUAGES.flatMap((language) => {
  const { lang } = language;
  const messages = texts[lang];
  const url = (key) => site + messages[key];
  const home = { tool: "", heading: "tagline", button: "drop.button", title: messages["meta.title"], description: messages["meta.description"], page: messages["path.home"] && lang };
  return [
    writePage(appPage.replace(/ *<!-- guide -->[^]*<!-- \/guide -->\n\n/, "").replace(/ *<!-- \/?home -->\n/g, ""), language, "path.home", home,
      { changelogs, alternates: alternates("path.home"), data: appData(messages, url("path.home"), lang) }),
    ...TOOLS.map((tool) => writePage(appPage.replace(/ *<!-- home -->[^]*<!-- \/home -->\n\n/, "").replace(/ *<!-- \/?guide -->\n/g, "").replaceAll("{{tool}}", tool), language, `path.${tool}`,
      { button: tool === "photos" ? "drop.button.photos" : "drop.button", heading: `guide.${tool}.title`, title: messages[`guide.${tool}.meta`], description: messages[`guide.${tool}.description`], page: lang },
      { changelogs, alternates: alternates(`path.${tool}`), data: appData(messages, url(`path.${tool}`), lang) })),
    ...Object.keys(ARTICLES).map(async (name) => {
      const markdown = await read(`articles/${lang}/${name}.md`);
      const title = articleTitle(markdown);
      const languages = LANGUAGES.map((other) => `<a href="${"../".repeat(messages[`path.${name}`].split("/").length - 1)}${texts[other.lang][`path.${name}`]}" lang="${other.lang}" hreflang="${other.lang}"${other.lang === lang ? ' aria-current="page"' : ""}>${other.lang.slice(0, 2).toUpperCase()}</a>`).join("");
      await writePage(articlePage.replace("{{{siteMap}}}", siteMap), language, `path.${name}`, { title, description: messages[`article.${name}.description`] },
        { jaw, languages, article: articleHtml(markdown), alternates: alternates(`path.${name}`), data: articleData(messages, url(`path.${name}`), lang, name, title) });
    }),
  ];
}));

/** One entry per page and language, each naming its translations. */
async function writeSitemap() {
  const keys = Object.keys(texts.en).filter((key) => key.startsWith("path."));
  const link = (lang, key) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${site}${(texts[lang] ?? texts.en)[key]}"/>`;
  const entries = keys.flatMap((key) => LANGUAGES.map(({ lang }) => `  <url><loc>${site}${texts[lang][key]}</loc>${[...LANGUAGES.map((other) => other.lang), "x-default"].map((other) => link(other, key)).join("")}</url>`));
  await writeFile(path.join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join("\n")}
</urlset>
`);
  // Search engines and AI assistants are all welcome.
  await writeFile(path.join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${site}sitemap.xml\n`);
}

/** The offline copy: every file of the site except what only other sites and crawlers use. */
async function writeServiceWorker() {
  const { files, id } = await fingerprint(".", (name) => !/^(cards\/|robots\.txt$|sitemap\.xml$)/.test(name));
  const urls = files.map((name) => `./${name.replace(/(^|\/)index\.html$/, "$1")}`);
  await writeFile(path.join(dist, "sw.js"), (await read("web/sw.js"))
    .replace("{{version}}", id)
    .replace('["{{files}}"]', JSON.stringify(urls)));
}
/** Repeats the page's policy as a header, which also binds the workers: they ignore the page's own tag. */
async function writeHeaders() {
  await writeFile(path.join(dist, "_headers"), `/*
  Content-Security-Policy: ${policy}; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer

/v/*
  Cache-Control: public, max-age=31536000, immutable
`);
}
await writeSitemap();
await writeServiceWorker();
await writeHeaders();
console.log(`built ${dist}`);
