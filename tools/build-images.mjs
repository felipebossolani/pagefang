// Draws the icons and the share cards into web/. Run it after changing the name, the copy or the icon.
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(root, ".toolchain/browsers");
// Loaded late: Playwright reads the variable above when it is imported.
const { chromium } = await import("@playwright/test");
const web = path.join(root, "web");
const read = (name) => readFile(path.join(root, name), "utf8");

const icon = await read("web/icon.svg");
const jaw = /<svg class="jaw"[\s\S]*?<\/svg>/.exec(await read("web/index.html"))[0];
const font = (await readFile(path.join(root, "node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2"))).toString("base64");

await Promise.all(["icons", "cards"].map((name) => mkdir(path.join(web, name), { recursive: true })));
const browser = await chromium.launch();

async function draw(file, width, height, html) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(web, file) });
  await page.close();
}

const tile = `<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${icon}`;
const card = (messages) => `<style>
  @font-face { font-family: Archivo; src: url(data:font/woff2;base64,${font}); font-weight: 100 900; font-stretch: 62% 125%; }
  * { box-sizing: border-box; margin: 0; }
  body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #0c090a; font-family: Archivo; }
  .jaw { position: absolute; z-index: 1; left: 90px; top: 88px; width: 1020px; }
  .letters { fill: #f3ebdd; clip-path: url(#bite); paint-order: stroke; stroke: #0c090a; stroke-width: 3px; }
  .holes { fill: #b00d20; }
  .sheet { position: absolute; left: 90px; top: 282px; width: 1020px; height: 348px; padding: 74px 40px 0; background: #f3ebdd; color: #17100f; text-align: center; }
  h1 { font-size: 76px; font-stretch: 65%; font-weight: 900; line-height: 1; letter-spacing: -0.01em; word-spacing: 0.08em; text-wrap: balance; }
  p { display: flex; justify-content: center; align-items: center; gap: 32px; margin-top: 22px; color: #b00d20; font-size: 30px; font-weight: 800; font-stretch: 80%; }
  strong { padding: 14px 26px 16px; background: #b00d20; color: #fff; font-size: 36px; font-weight: 850; }
</style>${jaw}<div class="sheet"><h1>${messages.tagline}</h1><p><strong>${messages["meta.cta"]}</strong>${messages["meta.by"]}</p></div>`;

await Promise.all([
  draw("icons/favicon-32.png", 32, 32, tile),
  draw("icons/apple-touch-icon.png", 180, 180, tile),
  draw("icons/icon-192.png", 192, 192, tile),
  draw("icons/icon-512.png", 512, 512, tile),
  ...["en", "pt-BR", "es"].map(async (lang) => draw(`cards/${lang}.png`, 1200, 630, card(JSON.parse(await read(`i18n/${lang}.json`))))),
]);
await browser.close();
