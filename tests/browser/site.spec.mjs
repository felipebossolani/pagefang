// What search engines and people find on every page listed in the sitemap.
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { simple, textPage } from "../lib/fixtures.mjs";
import { guardPrivacy, pdf } from "./guard.mjs";

guardPrivacy();

const site = "https://pagefang.com/";
const texts = Object.fromEntries(await Promise.all(["en", "pt-BR", "es"].map(async (lang) =>
  [lang, JSON.parse(await readFile(new URL(`../../i18n/${lang}.json`, import.meta.url), "utf8"))])));
const paths = Object.keys(texts.en).filter((key) => key.startsWith("path."));
const somePdf = simple({ pages: [textPage(0), textPage(1)] }).bytes;

test("Should_ListEveryPage_When_ReadingTheSitemap", async ({ request }) => {
  const listed = [...(await (await request.get("sitemap.xml")).text()).matchAll(/<loc>([^<]+)</g)].map(([, url]) => url);
  expect(listed.sort()).toEqual(Object.values(texts).flatMap((text) => paths.map((key) => site + text[key])).sort());
  expect(await (await request.get("robots.txt")).text()).toContain(`Sitemap: ${site}sitemap.xml`);
});

for (const [lang, text] of Object.entries(texts)) {
  test(`Should_ServeSoundPages_When_LanguageIs_${lang}`, async ({ page, request, baseURL }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const titles = new Set();
    for (const key of paths) {
      const folder = text[key];
      await page.goto(folder || "./");
      expect.soft(await page.content(), folder).not.toMatch(/\{\{|undefined/);
      const facts = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        headings: [...document.querySelectorAll("h1")].map((heading) => heading.textContent.length > 0),
        canonical: document.querySelector("link[rel=canonical]").href,
        alternates: Object.fromEntries([...document.querySelectorAll("link[hreflang]")].map((link) => [link.hreflang, link.href])),
        description: document.querySelector("meta[name=description]").content.length,
        data: JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent),
        links: [...document.querySelectorAll("a[href]")].map((link) => link.href),
        overflow: document.documentElement.scrollWidth - innerWidth,
      }));
      titles.add(await page.title());
      expect.soft(facts, folder).toMatchObject({
        lang, headings: [true], canonical: site + folder, data: { url: site + folder, inLanguage: lang },
        alternates: { en: site + texts.en[key], "pt-BR": site + texts["pt-BR"][key], es: site + texts.es[key], "x-default": site + texts.en[key] },
      });
      expect.soft(facts.overflow, folder).toBeLessThanOrEqual(0);
      expect.soft(facts.description, folder).toBeGreaterThan(70);
      // Link previews and search results cut longer texts.
      expect.soft(facts.description, folder).toBeLessThanOrEqual(125);
      expect.soft((await page.title()).length, folder).toBeLessThanOrEqual(60);
      for (const url of new Set(facts.links.filter((link) => link.startsWith(baseURL)))) expect.soft((await request.get(url)).ok(), url).toBe(true);
    }
    expect(titles.size).toBe(paths.length);
  });
}

for (const tool of ["shrink", "merge", "split", "organize", "images"]) {
  test(`Should_StartWithTheTool_When_OpeningThePageOf_${tool}`, async ({ page }) => {
    await page.goto(texts["pt-BR"][`path.${tool}`]);
    await page.waitForSelector("html[data-ready]");
    await expect(page.locator("h1")).toHaveText(texts["pt-BR"][`guide.${tool}.title`]);
    await page.setInputFiles("#file", pdf(somePdf));
    await expect(page.locator(`input[name=tool][value=${tool}]`)).toBeChecked();
    await expect(page.locator(`#tool-${tool}`)).toBeVisible();
    await expect(page.locator(".site-map")).toBeHidden();
  });
}

test("Should_SayWhatItDoesNotDo_When_OpeningTheHomePage", async ({ page }) => {
  await expect(page.locator("#limits dt")).toHaveCount(6);
  for (const reason of await page.locator("#limits dd").allTextContents()) expect(reason.length).toBeGreaterThan(40);
  await page.goto("merge-pdf/");
  await expect(page.locator("#limits")).toHaveCount(0);
});

test("Should_TranslateTextAndLinks_When_LanguageChangesOnAToolPage", async ({ page, baseURL }) => {
  await page.goto("merge-pdf/");
  await page.waitForSelector("html[data-ready]");
  await page.getByRole("button", { name: "Español" }).click();
  await expect(page.locator("h1")).toHaveText(texts.es["guide.merge.title"]);
  await expect(page.locator("#guide-title")).toHaveText(texts.es["guide.merge.how"]);
  await expect(page.locator('[data-i18n-href="path.split"]')).toHaveAttribute("href", new URL(texts.es["path.split"], baseURL).href);
});
