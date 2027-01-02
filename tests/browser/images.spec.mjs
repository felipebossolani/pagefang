// Pages become images. Poppler draws the same pages, to judge the drawings with other code.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { jpeg, jpegImage, makeFixtures, simple, draw, textPage } from "../lib/fixtures.mjs";
import { run, withTempDir, writeTemp } from "../lib/tools.mjs";
import { guardPrivacy, pdf } from "./guard.mjs";

const picture = await jpeg("rgb", 1200, 1600, 5);
const scan = (b) => ({ content: draw("Im"), resources: `/XObject << /Im ${jpegImage(b, picture, 1200, 1600, "/DeviceRGB")} 0 R >>` });
const report = simple({ pages: [textPage(0), scan, textPage(2)] }).bytes;

guardPrivacy();

async function choose(page, { pages = "", type = "image/jpeg", dpi = "150" } = {}) {
  await page.locator("input[name=tool][value=images]").check();
  await page.locator("#image-pages").fill(pages);
  await page.locator(`input[name=image-type][value="${type}"]`).check();
  await page.locator(`input[name=image-dpi][value="${dpi}"]`).check();
}

async function create(page) {
  await page.locator("#start").click();
  await expect(page.locator("#download")).toBeVisible();
  const waiting = page.waitForEvent("download");
  await page.locator("#download").click();
  const file = await waiting;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

/** Average difference, from 0 to 255, between an image and the page as Poppler draws it. */
const differenceFrom = (page, image, expected) => page.evaluate(async (both) => {
  const [one, two] = await Promise.all(both.map(async (text) => createImageBitmap(new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]))));
  // Shrunk to a quarter, so that only what a person would notice counts.
  const pixels = [one, two].map((picture) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(one.width / 4);
    canvas.height = Math.round(one.height / 4);
    const context = canvas.getContext("2d");
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  });
  return {
    size: [one.width, one.height], expected: [two.width, two.height],
    mean: pixels[0].reduce((sum, value, i) => sum + Math.abs(value - pixels[1][i]), 0) / pixels[0].length,
    ink: pixels[0].filter((value) => value < 200).length,
  };
}, [image, expected].map((bytes) => Buffer.from(bytes).toString("base64")));

async function popplerPage(dir, file, number, dpi) {
  await run("pdftoppm", ["-cropbox", "-png", "-r", String(dpi), "-f", String(number), "-singlefile", file, path.join(dir, `p${number}`)]);
  return readFile(path.join(dir, `p${number}.png`));
}

test("Should_GiveOneImage_When_OnePageIsChosen", async ({ page }) => {
  await page.setInputFiles("#file", pdf(report, "my report.pdf"));
  await choose(page, { pages: "2", type: "image/png" });
  await expect(page.locator("#losses")).toContainText("text you can select");
  const { name, bytes } = await create(page);
  expect(name).toBe("my report-2.png");
  await expect(page.locator("#result-title")).toHaveText("1 image");
  await expect(page.locator("#result-limit")).toBeHidden();
  await expect(page.locator("#shrink-next")).toBeHidden();
  await withTempDir(async (dir) => {
    const facts = await differenceFrom(page, bytes, await popplerPage(dir, await writeTemp(dir, "x.pdf", report), 2, 150));
    expect(Math.abs(facts.size[0] - facts.expected[0])).toBeLessThanOrEqual(1);
    expect(facts.mean).toBeLessThan(4);
    expect(facts.ink).toBeGreaterThan(1000);
  });
});

test("Should_GiveAZip_When_ThereAreManyPages", async ({ page }) => {
  await page.setInputFiles("#file", pdf(report));
  await choose(page, { dpi: "300" });
  const { name, bytes } = await create(page);
  expect(name).toBe("report-images.zip");
  await expect(page.locator("#result-title")).toHaveText("3 images");
  await withTempDir(async (dir) => {
    const archive = await writeTemp(dir, "x.zip", bytes);
    expect((await run("python3", ["-m", "zipfile", "-e", archive, dir])).code).toBe(0);
    const file = await writeTemp(dir, "x.pdf", report);
    for (const number of [1, 2, 3]) {
      const facts = await differenceFrom(page, await readFile(path.join(dir, `report-${number}.jpg`)), await popplerPage(dir, file, number, 300));
      expect.soft(facts.mean, `page ${number}`).toBeLessThan(4);
      expect.soft(facts.ink, `page ${number}`).toBeGreaterThan(200);
    }
  });
});

test("Should_DrawEveryKindOfPage_When_TheFixturesAreSound", async ({ page }) => {
  const fixtures = (await makeFixtures()).filter(({ name }) => ["cmyk", "rotated", "inherited", "transparency", "nested-forms", "everything"].includes(name));
  expect(fixtures.length).toBe(6);
  await withTempDir(async (dir) => {
    for (const { name, bytes: source, pages } of fixtures) {
      await page.goto("./");
      await page.waitForSelector("html[data-ready]");
      await page.setInputFiles("#file", pdf(source, `${name}.pdf`));
      await choose(page, { pages: String(Math.min(2, pages)) });
      const { bytes } = await create(page);
      const facts = await differenceFrom(page, bytes, await popplerPage(dir, await writeTemp(dir, `${name}.pdf`, source), Math.min(2, pages), 150));
      expect.soft(Math.abs(facts.size[0] - facts.expected[0]), name).toBeLessThanOrEqual(2);
      expect.soft(facts.mean, name).toBeLessThan(6);
    }
  });
});

test("Should_SayIt_When_APageIsTooLargeForTheResolution", async ({ page }) => {
  await page.setInputFiles("#file", pdf(Buffer.from(Buffer.from(report).toString("latin1").replace(/\/MediaBox ?\[[^\]]+\]/, (box) => "/MediaBox[0 0 3000 999]".padEnd(box.length)), "latin1")));
  await choose(page, { pages: "1", dpi: "300" });
  await create(page);
  await expect(page.locator("#result-limit")).toContainText("fewer dots: 1");
});

test("Should_StayOnTheOptions_When_ThePagesAreWrongOrTheWorkIsCancelled", async ({ page }) => {
  await page.setInputFiles("#file", pdf(report));
  await choose(page, { pages: "9" });
  await page.locator("#start").click();
  await expect(page.locator("#add-problem")).toContainText("3 pages");
  await page.locator("#image-pages").fill(Array(200).fill("1-3").join());
  await page.locator("#start").click();
  await page.locator("#cancel").click();
  await expect(page.locator("#start")).toBeVisible();
  await expect(page.locator("#status")).toContainText("Cancelled");
});

test("Should_OfferNothing_When_TheSavedImageIsNotThePage", async ({ page }) => {
  await page.evaluate(() => {
    const save = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
      const context = this.getContext("2d");
      context.fillRect(100, 100, 40, 20);
      save.call(this, done, type, quality);
    };
  });
  await page.setInputFiles("#file", pdf(report));
  await choose(page);
  await page.locator("#start").click();
  await expect(page.locator("#error-body")).toContainText("faithful image of page 1");
  await expect(page.locator("#download")).toBeHidden();
  await page.locator("#view-error .feedback-open").click();
  await expect(page.locator("#feedback-details")).toHaveText(/^PageFang \d+\.\d+\.\d+ · en · images · error\.draw\.page$/);
});

test("Should_ShareTheImages_When_TheDeviceCan", async ({ page }) => {
  await page.evaluate(() => {
    navigator.canShare = ({ files }) => files.length > 0;
    navigator.share = async ({ files }) => { document.title = files.map(({ name, type }) => `${name} ${type}`).join(); };
  });
  await page.setInputFiles("#file", pdf(report));
  await choose(page, { pages: "1, 3" });
  await create(page);
  await page.locator("#send").click();
  await expect(page).toHaveTitle("report-1.jpg image/jpeg,report-3.jpg image/jpeg");
});

test("Should_NameNothingPrivate_When_OpeningFeedback", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator("footer .feedback-open").click();
  await expect(page.locator("#feedback")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setInputFiles("#file", pdf(report, "secret name.pdf"));
  await choose(page, { pages: "1" });
  await create(page);
  await page.locator("#view-result .feedback-open").click();
  for (const template of ["problem", "idea"]) {
    const link = page.locator(`#feedback-${template}`);
    expect(await link.getAttribute("href")).toMatch(new RegExp(`^https://github\\.com/felipebossolani/pagefang/issues/new\\?template=${template}\\.yml&`));
    expect(await link.getAttribute("href")).not.toContain("secret");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

// Thin lines and small text in strong colors lose the most in a JPG.
const stripes = () => ({ content: Array.from({ length: 300 }, (_, i) => `${["1 0 0", "0 0 1", "0 1 0", "1 0 1"][i % 4]} rg ${50 + i * 1.7} 60 0.8 700 re f`).join("\n") });
const print = () => ({ content: Array.from({ length: 90 }, (_, i) => `${["1 0 0", "0 0 1", "0 0.5 0"][i % 3]} rg BT /F1 5 Tf 50 ${780 - i * 8} Td (Small colored print that is hard to keep 0123456789 and goes on and on) Tj ET`).join("\n") });
const hard = simple({ pages: [stripes, print, scan, textPage(0)] }).bytes;

test("Should_AcceptOnlyFaithfulImages_When_ThePageIsHardToSave", async ({ page }) => {
  const all = await page.evaluate(async (text) => {
    const { openPreview, pageImage } = await import(new URL("preview.js", document.querySelector("script[type=module]").src).href);
    const { pdf } = await openPreview(new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]));
    const made = [];
    for (const type of ["image/jpeg", "image/png"]) for (const dpi of [150, 300]) for (const number of [1, 2, 3, 4]) {
      const { ok, reason, pixel, mean, smooth, block } = await pageImage(pdf, number, dpi, type);
      made.push({ type, dpi, number, ok, reason, pixel, mean, smooth, block });
    }
    return made;
  }, Buffer.from(hard).toString("base64"));
  if (process.env.SHOW_DIFFERENCES) for (const one of all) console.log(test.info().project.name, JSON.stringify(one));
  // WebKit has no JPG without blurred colors, so there the first two pages must be refused.
  const mayRefuse = ({ type, number }) => test.info().project.name === "webkit" && type === "image/jpeg" && number <= 2;
  expect(all.filter((one) => !one.ok && !mayRefuse(one))).toEqual([]);
});

test("Should_SaveAsPng_When_AJpgWouldBlurThePage", async ({ page }) => {
  // What Safari does: color at half the resolution, whatever the quality asked for.
  await page.evaluate(() => {
    const save = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, type) { save.call(this, done, type, 0.3); };
  });
  await page.setInputFiles("#file", pdf(hard));
  await choose(page, { pages: "2, 4" });
  const { bytes } = await create(page);
  await expect(page.locator("#result-title")).toHaveText("2 images");
  await expect(page.locator("#result-limit")).toContainText("saved as PNG");
  expect(bytes.includes("report-2.png")).toBe(true);
});
