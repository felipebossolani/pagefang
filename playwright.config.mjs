import { defineConfig, devices } from "@playwright/test";

const port = 4180;
// Browsers live inside the project so the shared cache of other projects is never touched.
process.env.PLAYWRIGHT_BROWSERS_PATH ??= new URL(".toolchain/browsers", import.meta.url).pathname;

export default defineConfig({
  testDir: "tests/browser",
  outputDir: "test-results",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 6,
  // A job draws and compares pages, which takes longer than the default 5 s on a busy machine.
  expect: { timeout: 20_000 },
  timeout: 60_000,
  use: { baseURL: `http://localhost:${port}/`, locale: "en-US", serviceWorkers: "block" },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  webServer: { command: `node tools/serve.mjs ${port}`, port },
});
