import { expect, test } from "@playwright/test";

export const pdf = (bytes, name = "report.pdf") => ({ name, mimeType: "application/pdf", buffer: Buffer.from(bytes) });

/** Opens the page before each test, which fails on any error, outside request or request with a body. */
export function guardPrivacy() {
  test.beforeEach(async ({ page, baseURL }) => {
    const problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
    page.on("request", (request) => {
      const local = request.url().startsWith(baseURL) || /^(blob|data):/.test(request.url());
      if (!local || request.postData()) problems.push(`request: ${request.url()}`);
    });
    page.problems = problems;
    await page.goto("./");
    await page.waitForSelector("html[data-ready]");
  });

  test.afterEach(async ({ page }) => {
    expect(page.problems).toEqual([]);
  });
}
