// Fitting a size limit: one smaller file, or parts.
import { execFileSync } from "node:child_process";
import { readFile, readdir, stat } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { draw, jpeg, jpegImage, makeFixtures, simple, textPage } from "../lib/fixtures.mjs";
import { qpdfCheck, withTempDir, writeTemp } from "../lib/tools.mjs";
import { guardPrivacy, pdf } from "./guard.mjs";

const pictures = await Promise.all([1, 2, 3].map((seed) => jpeg("rgb", 1600, 2000, seed)));
const photos = simple({ pages: pictures.map((bytes) => (b) => ({ content: draw("Im", 288, 360), resources: `/XObject << /Im ${jpegImage(b, bytes, 1600, 2000, "/DeviceRGB")} 0 R >>` })) }).bytes;
const everything = (await makeFixtures()).find(({ name }) => name === "everything").bytes;

guardPrivacy();

async function fit(page, limit, unit = "KB") {
  await page.getByRole("radio", { name: "Fit a limit" }).check();
  await page.locator("#shrink-limit").fill(limit);
  await page.locator("#shrink-unit").selectOption(unit);
  await page.getByRole("button", { name: "Shrink", exact: true }).click();
}

async function download(page) {
  const waiting = page.waitForEvent("download");
  await page.locator("#download").click();
  return readFile(await (await waiting).path());
}

test("Should_UseTheGentlestStrength_When_ALimitIsGiven", async ({ page }) => {
  await page.setInputFiles("#file", pdf(photos));
  await fit(page, String(Math.round(photos.length / 1000) - 50));
  await expect(page.locator("#result-body")).toContainText("Strength used: Bite.");
  const bite = (await download(page)).length;
  await page.getByRole("button", { name: "Try another strength" }).click();
  await fit(page, String(Math.floor(bite / 1000) - 1));
  await expect(page.locator("#result-body")).toContainText("Strength used: Drain.");
  await expect(page.locator("#result-limit")).toBeHidden();
  const drained = await download(page);
  expect(drained.length).toBeLessThanOrEqual((Math.floor(bite / 1000) - 1) * 1000);
  await withTempDir(async (dir) => expect(await qpdfCheck(await writeTemp(dir, "x.pdf", drained))).toBe(""));
});

test("Should_OfferTheSmallestSafeFile_When_TheLimitIsTooLow", async ({ page }) => {
  await page.setInputFiles("#file", pdf(photos));
  await fit(page, "2");
  await expect(page.locator("#result-limit")).toContainText("did not fit in 2 kB");
  await expect(page.locator("#download")).toBeVisible();
  await expect(page.locator("#result-body")).not.toContainText("fits");
});

test("Should_AskForANumber_When_TheLimitIsNotOne", async ({ page }) => {
  await page.setInputFiles("#file", pdf(photos));
  await fit(page, "small");
  await expect(page.locator("#add-problem")).toContainText("Type the limit");
  await expect(page.locator("#shrink-limit")).toBeFocused();
  await fit(page, "500", "MB");
  await expect(page.locator("#add-problem")).toContainText("already under 500.0 MB");
});

test("Should_DownloadPartsUnderTheLimit_When_SplittingBySize", async ({ page }) => {
  await page.setInputFiles("#file", pdf(photos, "scan.pdf"));
  await page.getByRole("radio", { name: "Split", exact: true }).check();
  await page.getByRole("radio", { name: "Parts up to a size" }).check();
  const limit = Math.ceil((photos.length * 0.7) / 1000);
  await page.locator("#split-limit").fill(String(limit));
  await page.locator("#split-unit").selectOption("KB");
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.locator("#result-title")).toHaveText("2 files");
  const bytes = await download(page);
  await withTempDir(async (dir) => {
    execFileSync("python3", ["-c", "import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", await writeTemp(dir, "x.zip", bytes), `${dir}/out`]);
    const names = (await readdir(`${dir}/out`)).sort();
    expect(names).toEqual(["scan-1-2.pdf", "scan-3.pdf"]);
    for (const name of names) {
      expect((await stat(`${dir}/out/${name}`)).size).toBeLessThanOrEqual(limit * 1000);
      expect(await qpdfCheck(`${dir}/out/${name}`)).toBe("");
    }
  });
  await page.getByRole("button", { name: "Change something" }).click();
  await page.locator("#split-limit").fill("20");
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Page 1 alone has");
  await page.getByRole("button", { name: "Change something" }).click();
  await expect(page.locator("#split-limit")).toHaveValue("20");
});

test("Should_ShowTheLimit_When_TheBrowserRestoresTheChoice", async ({ page }) => {
  // Chosen without an event, as Firefox does after a reload.
  await page.locator("input[name=split][value=fit]").evaluate((input) => { input.checked = true; });
  await page.setInputFiles("#file", pdf(photos));
  await page.getByRole("radio", { name: "Split", exact: true }).check();
  await expect(page.locator("#split-limit")).toBeVisible();
  await expect(page.locator("#split-ranges")).toBeHidden();
});

test("Should_KeepBookmarks_When_MergingWholeFiles", async ({ page }) => {
  const plain = simple({ pages: [textPage(0)] }).bytes;
  await page.setInputFiles("#file", [pdf(everything, "rich.pdf"), pdf(plain, "b.pdf")]);
  await expect(page.locator("#losses")).not.toContainText("bookmarks");
  await expect(page.locator("#losses")).toContainText("title and author of every file but the first");
  await page.getByRole("textbox", { name: "Pages: rich.pdf" }).fill("1-2");
  await expect(page.locator("#losses")).toContainText("bookmarks that lead to pages left out");
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  expect((await download(page)).toString("latin1")).toContain("/Title(Chapter 2)");
});
