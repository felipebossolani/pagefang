import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { makeFixtures, simple, textPage } from "../lib/fixtures.mjs";
import { extractText, qpdfCheck, withTempDir, writeTemp } from "../lib/tools.mjs";
import { guardPrivacy, pdf } from "./guard.mjs";

const fixtures = Object.fromEntries((await makeFixtures()).map(({ name, bytes }) => [name, bytes]));
const report = (pages, first = 0) => simple({ pages: Array.from({ length: pages }, (_, i) => textPage(first + i)) }).bytes;

guardPrivacy();

const tool = (page, name) => page.getByRole("radio", { name, exact: true }).check();
const tile = (page, n) => page.getByRole("button", { name: new RegExp(`^Page ${n},`) });
const order = (page) => page.locator("#page-grid li").evaluateAll((all) => all.map((item) => Number(item.dataset.page) + 1));

async function download(page) {
  await expect(page.locator("#download")).toBeVisible();
  const waiting = page.waitForEvent("download");
  await page.locator("#download").click();
  const file = await waiting;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

/** Page numbers printed on the pages of a file, which must also be valid. */
const numbersIn = (bytes) => withTempDir(async (dir) => {
  const file = await writeTemp(dir, "x.pdf", bytes);
  expect(await qpdfCheck(file)).toBe("");
  return [...(await extractText(file)).matchAll(/Page (\d+) of/g)].map(([, n]) => Number(n));
});

test("Should_JoinFilesInOrder_When_Merging", async ({ page }) => {
  await page.setInputFiles("#file", [pdf(report(2), "a.pdf"), pdf(report(3, 10), "b.pdf")]);
  await expect(page.locator("#file-name")).toHaveText("2 files");
  await expect(page.getByRole("radio", { name: "Shrink", exact: true })).toBeDisabled();
  await page.setInputFiles("#more", pdf(report(1, 20), "c.pdf"));
  await page.getByRole("button", { name: "Move up: c.pdf" }).click();
  await expect(page.getByRole("status").first()).toHaveText("c.pdf is now number 2.");
  await page.getByRole("textbox", { name: "Pages: b.pdf" }).fill("3, 1-2");
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.locator("#result-title")).toHaveText("6 pages");
  const { name, bytes } = await download(page);
  expect(name).toBe("a-merged.pdf");
  expect(await numbersIn(bytes)).toEqual([1, 2, 21, 13, 11, 12]);
});

test("Should_SayWhatIsLeftOut_When_MergingARichDocument", async ({ page }) => {
  await page.setInputFiles("#file", [pdf(fixtures.everything, "rich.pdf"), pdf(report(1), "b.pdf")]);
  await expect(page.locator("#losses")).toContainText("form fields");
  await expect(page.locator("#losses")).toContainText("attached files");
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.locator("#left-out")).toContainText("attached files");
  await expect(page.locator("#check-visual")).toContainText("of 5");
});

test("Should_KeepTheGoodFiles_When_OneCannotBeOpened", async ({ page }) => {
  await page.setInputFiles("#file", [pdf(report(1), "a.pdf"), pdf(fixtures["encrypted-user"], "<b>locked</b>.pdf")]);
  await expect(page.locator("#add-problem")).toHaveText(/^<b>locked<\/b>\.pdf: This PDF asks for a password/);
  await expect(page.locator("#merge-list li")).toHaveCount(1);
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.locator("#add-problem")).toHaveText("Add at least one more file to merge.");
});

test("Should_MergeFilesWithRestrictions_When_Confirmed", async ({ page }) => {
  await page.setInputFiles("#file", [pdf(report(1), "a.pdf"), pdf(fixtures["encrypted-owner"], "b.pdf")]);
  await expect(page.locator("#losses")).toContainText("the restrictions");
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await page.getByRole("button", { name: "I am allowed, continue" }).click();
  await expect(page.locator("#result-title")).toHaveText("4 pages");
  await expect(page.locator("#left-out")).toContainText("the restrictions");
});

test("Should_ExtractPages_When_SplittingByRanges", async ({ page }) => {
  await page.setInputFiles("#file", pdf(report(6)));
  await tool(page, "Split");
  const ranges = page.locator("#split-ranges");
  await ranges.fill("2-9");
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.locator("#add-problem")).toContainText("It has 6 pages");
  await expect(ranges).toBeFocused();
  await ranges.fill("2-3, 6");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Split", exact: true }).click();
  const { name, bytes } = await download(page);
  expect(name).toBe("report-selection.pdf");
  expect(await numbersIn(bytes)).toEqual([2, 3, 6]);
});

test("Should_DownloadAZip_When_SplittingEveryPage", async ({ page }) => {
  await page.setInputFiles("#file", pdf(report(11), "relatório.pdf"));
  await tool(page, "Split");
  await page.getByRole("radio", { name: "One file per page" }).check();
  await page.getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.locator("#result-title")).toHaveText("11 files");
  const { name, bytes } = await download(page);
  expect(name).toBe("relatório-split.zip");
  await withTempDir(async (dir) => {
    const file = await writeTemp(dir, "x.zip", bytes);
    execFileSync("python3", ["-c", "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])", file, dir]);
    for (const n of [1, 2, 11]) expect(await numbersIn(await readFile(`${dir}/relatório-${String(n).padStart(2, "0")}.pdf`))).toEqual([n]);
  });
});

test("Should_SaveTheNewOrder_When_PagesAreOrganized", async ({ page }) => {
  await page.setInputFiles("#file", pdf(fixtures.everything));
  await tool(page, "Organize");
  await expect(page.locator("#page-grid canvas:not([width='0'])")).toHaveCount(4);
  await expect(page.locator("#start")).toBeDisabled();
  await tile(page, 1).click();
  await page.getByRole("button", { name: "Move forward" }).click();
  expect(await order(page)).toEqual([2, 1, 3, 4]);
  await page.getByRole("button", { name: "Rotate" }).click();
  await tile(page, 1).click();
  await tile(page, 3).click();
  await page.getByRole("button", { name: "Delete" }).click();
  expect(await order(page)).toEqual([2, 1, 4]);
  await expect(page.locator("#deleted")).toBeVisible();
  await expect(page.locator("#losses")).toContainText("accessibility tags");
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await order(page)).toEqual([2, 1, 3, 4]);
  await expect(page.locator("#deleted")).toBeHidden();
  await page.getByRole("button", { name: "Redo" }).click();
  await page.getByRole("button", { name: "Create the new PDF" }).click();
  await expect(page.locator("#result-title")).toHaveText("3 pages");
  const { name, bytes } = await download(page);
  expect(name).toBe("report-pagefang.pdf");
  expect(await numbersIn(bytes)).toEqual([2, 1, 4]);
  await page.getByRole("button", { name: "Change something" }).click();
  expect(await order(page)).toEqual([2, 1, 4]);
});

test("Should_Organize_When_OnlyTheKeyboardIsUsed", async ({ page }) => {
  await page.setInputFiles("#file", pdf(report(4)));
  await tool(page, "Organize");
  await tile(page, 1).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tile(page, 2)).toBeFocused();
  await page.keyboard.press("Alt+ArrowRight");
  expect(await order(page)).toEqual([1, 3, 2, 4]);
  await expect(tile(page, 2)).toBeFocused();
  await page.keyboard.press("Delete");
  expect(await order(page)).toEqual([1, 3, 4]);
  await expect(tile(page, 4)).toBeFocused();
  await page.keyboard.press("Control+z");
  expect(await order(page)).toEqual([1, 3, 2, 4]);
});

test("Should_MoveThePage_When_ItIsDragged", async ({ page }) => {
  await page.setInputFiles("#file", pdf(report(4)));
  await tool(page, "Organize");
  await tile(page, 1).scrollIntoViewIfNeeded();
  const [from, to] = [await tile(page, 1).boundingBox(), await tile(page, 3).boundingBox()];
  await page.mouse.move(from.x + 40, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(to.x + 30, to.y + 30, { steps: 8 });
  await page.mouse.up();
  expect(await order(page)).toEqual([2, 3, 1, 4]);
  await expect(tile(page, 1)).toHaveAttribute("aria-pressed", "false");
});

test("Should_DrawThumbnails_When_TheyScrollAwayAndBack", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.setInputFiles("#file", pdf(report(60)));
  await tool(page, "Organize");
  const drawn = (n) => tile(page, n).locator("canvas").evaluate((canvas) => canvas.width);
  for (let i = 0; i < 4; i++) {
    await tile(page, 60).scrollIntoViewIfNeeded();
    await tile(page, 1).scrollIntoViewIfNeeded();
  }
  await expect.poll(() => drawn(1)).toBeGreaterThan(0);
  await expect.poll(() => drawn(60)).toBe(0);
  await tile(page, 60).scrollIntoViewIfNeeded();
  await expect.poll(() => drawn(60)).toBeGreaterThan(0);
});

test("Should_KeepTheWork_When_TheLanguageChanges", async ({ page }) => {
  await page.setInputFiles("#file", pdf(report(3)));
  await tool(page, "Organize");
  await page.locator("[data-page='0'] button").click();
  await page.locator("#page-later").click();
  await page.getByRole("button", { name: "Español" }).click();
  await expect(page.locator("#start")).toHaveText("Crear el nuevo PDF");
  expect(await order(page)).toEqual([2, 1, 3]);
});

test("Should_AskFirst_When_AMergedFileIsSigned", async ({ page }) => {
  await page.setInputFiles("#file", [pdf(report(1), "a.pdf"), pdf(fixtures.signed, "b.pdf")]);
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("digital signature invalid");
  await page.getByRole("button", { name: "Continue and lose the signature" }).click();
  await expect(page.locator("#result-title")).toHaveText("2 pages");
});

test("Should_FitTheScreen_When_ItIs360PixelsWide", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  for (const language of ["English", "Português", "Español"]) {
    await page.getByRole("button", { name: language }).click();
    await page.setInputFiles("#file", pdf(report(5), `${"long-name-".repeat(9)}.pdf`));
    for (const name of ["shrink", "merge", "split", "organize"]) {
      await page.locator(`input[name=tool][value=${name}]`).check();
      await expect.poll(overflow, `${language} ${name}`).toBeLessThanOrEqual(0);
    }
    await page.locator("#view-options .other-file").click();
  }
});
