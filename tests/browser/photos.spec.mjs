// Photos become a PDF, and the page proves that each one looks like the photo it came from.
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { Engine } from "../../web/src/engine.js";
import { jpeg, simple, textPage } from "../lib/fixtures.mjs";
import { asPhone, png, wideProfile } from "../lib/photos.mjs";
import { qpdfCheck, renderPages, wasmPath, withTempDir, writeTemp } from "../lib/tools.mjs";
import { guardPrivacy, pdf } from "./guard.mjs";

const [one, two, three] = await Promise.all([1, 2, 3].map((seed) => jpeg("rgb", 1200, 900, seed)));
const photo = (buffer, name) => ({ name, mimeType: name.endsWith("png") ? "image/png" : "image/jpeg", buffer });
const order = (page) => page.locator("#page-grid li").evaluateAll((all) => all.map((item) => Number(item.dataset.page) + 1));

guardPrivacy();

async function download(page) {
  await expect(page.locator("#download")).toBeVisible();
  const waiting = page.waitForEvent("download");
  await page.locator("#download").click();
  const file = await waiting;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

test("Should_MakeOnePdf_When_PhotosAreChosen", async ({ page }) => {
  await page.setInputFiles("#file", [photo(asPhone(one, { orientation: 6 }), "IMG 1.jpg"), photo(two, "IMG 2.jpg")]);
  await expect(page.locator("#file-name")).toHaveText("2 photos");
  await expect(page.locator("#tools")).toBeHidden();
  await expect(page.locator("#start")).toBeEnabled();
  await page.getByRole("button", { name: /^Page 1,/ }).click();
  await page.getByRole("button", { name: "Move forward" }).click();
  await page.setInputFiles("#more-photos", photo(three, "IMG 3.jpg"));
  await expect(page.locator("#file-name")).toHaveText("3 photos");
  expect(await order(page)).toEqual([2, 1, 3]);
  await page.getByRole("button", { name: "Create the PDF" }).click();
  await expect(page.locator("#result-title")).toHaveText("3 pages");
  await expect(page.locator("#check-features")).toContainText("Nothing was compressed again");
  await expect(page.locator("#left-out")).toBeHidden();
  const { name, bytes } = await download(page);
  expect(name).toBe("IMG 1-3.pdf");
  expect(bytes.includes("Secret")).toBe(false);
  await withTempDir(async (dir) => {
    const file = await writeTemp(dir, "x.pdf", bytes);
    expect(await qpdfCheck(file)).toBe("");
    const upright = (await renderPages(file, dir)).map((ppm) => {
      const [width, height] = /^P6\s+(\d+)\s+(\d+)/.exec(ppm.subarray(0, 40).toString("latin1")).slice(1).map(Number);
      return height > width;
    });
    expect(upright).toEqual([false, true, false]);
  });
  await page.getByRole("button", { name: "Shrink this PDF" }).click();
  await expect(page.locator("#file-name")).toHaveText("IMG 1-3.pdf");
  await expect(page.locator("#tool-shrink")).toBeVisible();
});

test("Should_JoinPhotosAndPdfs_When_OpenedTogether", async ({ page }) => {
  await page.setInputFiles("#file", [pdf(simple({ pages: [textPage(0)] }).bytes, "a.pdf"), photo(one, "b.jpg")]);
  await expect(page.locator("#file-name")).toHaveText("2 files");
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.locator("#result-title")).toHaveText("2 pages");
});

test("Should_SayWhy_When_APhotoCannotBeRead", async ({ page }) => {
  await page.setInputFiles("#file", [photo(one.subarray(0, 9000), "cut.jpg"), photo(two, "good.jpg")]);
  await expect(page.locator("#add-problem")).toContainText("cut.jpg: This photo is damaged");
  await expect(page.locator("#file-name")).toHaveText("good.jpg");
  await page.setInputFiles("#more-photos", photo(Buffer.from("GIF89a"), "x.jpg"));
  await expect(page.locator("#add-problem")).toContainText("does not look like");
  await page.getByRole("button", { name: "Create the PDF" }).click();
  expect((await download(page)).name).toBe("good.pdf");
});

test("Should_KeepThePhotos_When_TheLanguageChanges", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.setInputFiles("#file", [photo(one, "a.jpg"), photo(two, "b.jpg")]);
  await page.getByRole("button", { name: "Português" }).click();
  await expect(page.locator("#file-name")).toHaveText("2 fotos");
  await expect(page.locator("#start")).toHaveText("Criar o PDF");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("Should_CatchAWrongPage_When_ComparingWithThePhoto", async ({ page }) => {
  const engine = async () => Engine.load(await WebAssembly.compile(await readFile(wasmPath)));
  const compare = (source, made) => page.evaluate(async ([a, b]) => {
    const { comparePhoto } = await import(new URL("preview.js", document.querySelector("script[type=module]").src).href);
    const blob = (text) => new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]);
    return comparePhoto(blob(a), blob(b));
  }, [source, made].map((bytes) => Buffer.from(bytes).toString("base64")));
  // Small print is the hardest to draw the same way at another size.
  const print = png({ width: 1240, height: 1754, kind: 0, sample: (x, y) => (y % 24 < 14 && (x * 7 + (y >> 2) * 13) % 11 < 4 && x > 90 && x < 1150 ? 20 : 245) });
  const clear = png({ width: 400, height: 300, kind: 6, sample: (x, y, c) => (c === 3 ? (x < 200 ? 255 : 90) : (x + y * c) % 256) });
  const wide = asPhone(two, { profile: wideProfile() });
  const good = [["print", print], ["wide colors", wide], ["clear", clear], ...[1, 2, 3, 4, 5, 6, 7, 8].map((orientation) => [`turned ${orientation}`, asPhone(one, { orientation })])];
  const worst = { mean: 0, smooth: 0, block: 0 };
  for (const [name, source] of good) {
    const verdict = await compare(source, (await engine()).photo(source));
    for (const key in worst) worst[key] = Math.max(worst[key], verdict[key]);
    expect.soft(verdict, name).toMatchObject({ ok: true });
  }
  if (process.env.SHOW_DIFFERENCES) console.log(test.info().project.name, JSON.stringify(worst));
  for (const [first, second] of [[1, 2], [1, 3], [6, 8], [5, 7], [1, 6]]) {
    const made = (await engine()).photo(asPhone(one, { orientation: second }));
    expect.soft((await compare(asPhone(one, { orientation: first }), made)).ok, `${first} as ${second}`).toBe(false);
  }
});
