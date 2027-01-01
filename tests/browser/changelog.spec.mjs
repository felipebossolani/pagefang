import { expect, test } from "@playwright/test";
import { guardPrivacy } from "./guard.mjs";

guardPrivacy();

const open = (page) => page.locator("#changelog-open").click();

for (const [lang, button, title, day] of [["en", "English", "What's new", "January 1, 2027"], ["pt-BR", "Português", "Novidades", "1 de janeiro de 2027"], ["es", "Español", "Novedades", "1 de enero de 2027"]]) {
  test(`Should_ShowTheChangelog_When_LanguageIs_${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.getByRole("button", { name: button }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await open(page);
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[data-changelog]:visible")).toHaveCount(1);
    await expect(dialog.locator("time:visible").first()).toHaveText(day);
    const releases = dialog.locator(".releases");
    expect(await releases.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
    expect(await releases.evaluate((box) => box.scrollHeight - box.clientHeight)).toBeGreaterThan(0);
    await dialog.getByRole("link").last().scrollIntoViewIfNeeded();
    await expect(dialog.locator(".close")).toBeInViewport();
  });
}

test("Should_CloseTheChangelog_When_AskedInAnyUsualWay", async ({ page }) => {
  const dialog = page.locator("#changelog");
  for (const close of [() => dialog.locator(".close").click(), () => page.keyboard.press("Escape"), () => page.mouse.click(5, 5)]) {
    await open(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("heading", { level: 2 }).click();
    await expect(dialog).toBeVisible();
    await close();
    await expect(dialog).toBeHidden();
  }
});
