import { expect, test } from "@playwright/test";
import { guardPrivacy } from "./guard.mjs";

guardPrivacy();

for (const [folder, lang, button, title] of [["", "en", "EN", "Changelog"], ["pt-br/", "pt-BR", "PT", "Novidades"], ["es/", "es", "ES", "Novedades"]]) {
  test(`Should_OpenTheChangelog_When_LanguageIs_${lang}`, async ({ page, context, baseURL }) => {
    await page.getByRole("button", { name: { EN: "English", PT: "Português", ES: "Español" }[button] }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    const opened = context.waitForEvent("page");
    await page.locator("#changelog").click();
    const changelog = await opened;
    const problems = [];
    changelog.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
    await changelog.reload();
    expect(changelog.url()).toBe(new URL(`${folder}changelog/`, baseURL).href);
    await expect(changelog.locator("html")).toHaveAttribute("lang", lang);
    await expect(changelog.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(changelog.locator("link[rel=canonical]")).toHaveAttribute("href", `https://pagefang.com/${folder}changelog/`);
    expect(await changelog.content()).not.toContain("{{");
    await changelog.setViewportSize({ width: 360, height: 740 });
    expect(await changelog.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
    await changelog.locator("header .quiet").click();
    await expect(changelog).toHaveURL(new URL(folder, baseURL).href);
  });
}
