import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { guardPrivacy, pdf } from "./guard.mjs";
import { Engine, Status, Strength } from "../../web/src/engine.js";
import { draw, grainyScan, jpeg, jpegImage, makeFixtures, rawImage, simple, textPage } from "../lib/fixtures.mjs";
import { qpdfCheck, raster, run, wasmPath, withTempDir, writeTemp } from "../lib/tools.mjs";

const picture = await jpeg("rgb", 1600, 2000, 60);
const withPhoto = simple({
  pages: [
    textPage(0),
    (b) => ({ content: draw("Im", 288, 360), resources: `/XObject << /Im ${jpegImage(b, picture, 1600, 2000, "/DeviceRGB")} 0 R >>` }),
    textPage(1), textPage(2),
  ],
}).bytes;
const fixtures = Object.fromEntries((await makeFixtures()).map(({ name, bytes }) => [name, bytes]));

/** Opens without a password, but does not allow changes. */
const lockedScan = () => withTempDir(async (dir) => {
  await run("qpdf", [await writeTemp(dir, "x.pdf", withPhoto), "--encrypt", "", "owner", "256", "--modify=none", "--", `${dir}/locked.pdf`]);
  return readFile(`${dir}/locked.pdf`);
});

guardPrivacy();

for (const strength of ["Nibble", "Bite", "Drain"]) {
  test(`Should_OfferAVerifiedFile_When_StrengthIs${strength}`, async ({ page }) => {
    await page.setInputFiles("#file", pdf(withPhoto));
    await page.getByRole("radio", { name: strength }).check();
    await page.getByRole("button", { name: "Shrink" }).click();
    await expect(page.locator("#result-title")).toContainText("→");
    await expect(page.locator("#check-visual")).toContainText(strength === "Nibble" ? "1, 4" : "1, 2, 4");
    await expect(page.locator("#compare canvas")).toHaveCount(2);
    const waiting = page.waitForEvent("download");
    await page.locator("#download").click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe("report-pagefang.pdf");
    const bytes = await readFile(await download.path());
    expect(bytes.length).toBeLessThan(withPhoto.length);
    await withTempDir(async (dir) => expect(await qpdfCheck(await writeTemp(dir, "x.pdf", bytes))).toBe(""));
  });
}

test("Should_KeepTheOriginal_When_SignedAndNotConfirmed", async ({ page }) => {
  await page.setInputFiles("#file", pdf(fixtures.signed));
  await page.getByRole("button", { name: "Shrink" }).click();
  await expect(page.getByRole("dialog")).toContainText("digital signature invalid");
  await expect(page.getByRole("button", { name: "Keep the original" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#view-options")).toBeVisible();
});

test("Should_AskFirst_When_FileHasRestrictions", async ({ page }) => {
  const locked = await lockedScan();
  await page.setInputFiles("#file", pdf(locked, "locked.pdf"));
  await expect(page.locator("#losses")).toContainText("the restrictions set by whoever made it");
  await page.getByRole("button", { name: "Shrink", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("This PDF has restrictions");
  await expect(page.getByRole("button", { name: "Keep the original" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#view-options")).toBeVisible();
  await page.getByRole("button", { name: "Shrink", exact: true }).click();
  await page.getByRole("button", { name: "I am allowed, continue" }).click();
  await expect(page.locator("#left-out")).toContainText("the restrictions");
  const waiting = page.waitForEvent("download");
  await page.locator("#download").click();
  const bytes = await readFile(await (await waiting).path());
  expect(bytes.length).toBeLessThan(locked.length);
  expect(bytes.includes("/Encrypt")).toBe(false);
  await withTempDir(async (dir) => expect(await qpdfCheck(await writeTemp(dir, "x.pdf", bytes))).toBe(""));
});

test("Should_ExplainWhy_When_FileCannotBeOpened", async ({ page }) => {
  await page.setInputFiles("#file", pdf(fixtures["encrypted-user"]));
  await expect(page.getByRole("alert")).toContainText("asks for a password");
  await page.getByRole("button", { name: "Choose another file" }).click();
  await page.setInputFiles("#file", pdf(Buffer.from("hello")));
  await expect(page.getByRole("alert")).toContainText("does not look like a PDF");
});

test("Should_ShowFileNameAsText_When_ItContainsHtml", async ({ page }) => {
  await page.setInputFiles("#file", pdf(withPhoto, "<img src=x>.pdf"));
  await expect(page.locator("#file-name")).toHaveText("<img src=x>.pdf");
});

test("Should_KeepTheDocument_When_LanguageChanges", async ({ page }) => {
  await page.setInputFiles("#file", pdf(withPhoto));
  await expect(page.locator("#file-info")).toContainText("4 pages");
  await page.getByRole("button", { name: "Português" }).click();
  await expect(page.locator("#file-info")).toContainText("4 páginas");
  await expect(page.locator("#start")).toHaveText("Diminuir");
});

test("Should_KeepTheDocument_When_WorkIsCancelled", async ({ page }) => {
  const scan = await jpeg("rgb", 2480, 3508, 61);
  // A trailing comment makes every image unique, so there is enough work to interrupt.
  const pages = Array.from({ length: 16 }, (_, i) => (b) => ({
    content: draw("Im", 595, 842),
    resources: `/XObject << /Im ${jpegImage(b, Buffer.concat([scan, Buffer.from(`\n${i}`)]), 2480, 3508, "/DeviceRGB")} 0 R >>`,
  }));
  await page.setInputFiles("#file", pdf(simple({ pages }).bytes));
  await page.getByRole("button", { name: "Shrink" }).click();
  await expect(page.locator("#work-saved")).toContainText("drained");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("#view-options")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Cancelled");
  await expect.poll(() => page.workers().length).toBe(0);
});

test("Should_StayUsable_When_TheEngineCrashes", async ({ page, context }) => {
  await context.route("**/pagefang.wasm", (route) => route.fulfill({ contentType: "application/wasm", body: "broken" }));
  await page.setInputFiles("#file", pdf(withPhoto));
  await expect(page.getByRole("alert")).toContainText("stopped unexpectedly");
  await context.unroute("**/pagefang.wasm");
  await page.getByRole("button", { name: "Choose another file" }).click();
  await page.setInputFiles("#file", pdf(withPhoto));
  await expect(page.locator("#file-info")).toContainText("4 pages");
});

/** Runs the same visual gate the app uses, on two files given by the test. */
const compare = (page, before, after, numbers, strength) =>
  page.evaluate(async ([one, two, list, level]) => {
    const { comparePages, openPreview } = await import(new URL("preview.js", document.querySelector("script[type=module]").src).href);
    const blob = (text) => new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]);
    const [a, b] = [await openPreview(blob(one)), await openPreview(blob(two))];
    const verdict = await comparePages(a.pdf, b.pdf, list ?? Array.from({ length: a.pdf.numPages }, (_, i) => i + 1), level);
    await Promise.all([a.destroy(), b.destroy()]);
    return verdict;
  }, [Buffer.from(before).toString("base64"), Buffer.from(after).toString("base64"), numbers, strength]);

/** A 300 dpi scan of a printed photo: black dots on white, the hardest case for resampling. */
async function halftone() {
  const [w, h, cell] = [1600, 2000, 6];
  const dots = Buffer.alloc(w * h * 3, 255);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const radius = (cell / 2) * (0.3 + 0.7 * (y / h));
      const inside = Math.hypot((x % cell) - cell / 2 + 0.5, (y % cell) - cell / 2 + 0.5) < radius;
      if (inside) dots.fill(20, (y * w + x) * 3, (y * w + x) * 3 + 3);
    }
  }
  const full = (add) => simple({ pages: [(b) => ({ content: draw("Im", 384, 480), resources: `/XObject << /Im ${add(b)} 0 R >>` })] }).bytes;
  const lossless = full((b) => b.stream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /BitsPerComponent 8 /ColorSpace /DeviceRGB`, dots, { deflate: true }));
  const { data, width, height } = await withTempDir(async (dir) => {
    await run("pdftoppm", ["-jpeg", "-jpegopt", "quality=92", "-r", "300", "-singlefile", await writeTemp(dir, "x.pdf", lossless), `${dir}/scan`]);
    const bytes = await readFile(`${dir}/scan.jpg`);
    const frame = bytes.indexOf(Buffer.from([0xff, 0xc0]));
    return { data: bytes, height: bytes.readUInt16BE(frame + 5), width: bytes.readUInt16BE(frame + 7) };
  });
  return simple({ pages: [(b) => ({ content: draw("Im", 595, 842), resources: `/XObject << /Im ${jpegImage(b, data, width, height, "/DeviceRGB")} 0 R >>` })] }).bytes;
}

for (const [level, strength] of Object.entries(Strength)) {
  test(`Should_PassTheVisualCheck_When_OutputIsGood_${level}`, async ({ page }) => {
    test.setTimeout(60_000);
    const module = await WebAssembly.compile(await readFile(wasmPath));
    const worst = { pixel: 0, mean: 0, smooth: 0, block: 0 };
    for (const { name, bytes, status } of [...(await makeFixtures()), { name: "photo", bytes: withPhoto, status: Status.OK }, { name: "grainy-scan", bytes: await grainyScan(), status: Status.OK }]) {
      if (status !== Status.OK) continue;
      const { bytes: output } = (await Engine.load(module)).shrink(bytes, strength, { allowSigned: true });
      if (!output) continue;
      const verdict = await compare(page, bytes, output, null, strength);
      for (const row of verdict.pages) for (const key in worst) worst[key] = Math.max(worst[key], row[key]);
      expect.soft(verdict, name).toMatchObject({ ok: true });
    }
    if (process.env.SHOW_DIFFERENCES) console.log(test.info().project.name, level, JSON.stringify(worst));
  });
}

test("Should_OfferAnotherStrength_When_DrainErasesPrintedDots", async ({ page }) => {
  await page.setInputFiles("#file", pdf(await halftone()));
  await page.getByRole("radio", { name: "Drain" }).check();
  await page.getByRole("button", { name: "Shrink" }).click();
  await expect(page.getByRole("alert")).toContainText("looked different from the original in our check (page 1)");
  await page.getByRole("button", { name: "Try another strength" }).click();
  await page.getByRole("radio", { name: "Bite" }).check();
  await page.getByRole("button", { name: "Shrink" }).click();
  await expect(page.locator("#result-title")).toContainText("→");
});

test("Should_RefuseTheFile_When_APageWasDamaged", async ({ page }) => {
  const document = (seed, side, extra = []) => simple({
    pages: [(b) => ({ content: draw("Im", side, side), resources: `/XObject << /Im ${rawImage(b, 100, 100, 3, { seed })} 0 R >>` }), ...extra],
  }).bytes;
  const good = document(1, 100);
  const cases = [
    [document(2, 100), "pixels"],
    [document(1, 90), "pixels"],
    [simple({ pages: [textPage(0)] }).bytes, "text"],
    [document(1, 100, [textPage(0)]), "pages"],
  ];
  for (const [bad, reason] of cases) {
    for (const strength of Object.values(Strength)) {
      expect(await compare(page, good, bad, [1], strength), reason).toMatchObject({ ok: false, reason });
    }
  }
});

/** Page damage on the picture that Drain leaves, at its own 100 dpi. Sizes are in pixels of that copy. */
const DAMAGE = {
  "one letter erased": (page) => page.fill(139, 474, 7, 13, 236),
  "a word erased": (page) => page.fill(139, 474, 42, 14, 236),
  "a line erased": (page) => page.fill(76, 474, 667, 15, 236),
  "a spot of ink": (page) => page.fill(417, 480, 7, 10, 0),
  "a lost JPEG block": (page) => page.fill(304, 800, 16, 16, 128),
  "shifted by one pixel": (page) => page.map((at, x, y, c) => at(x - 1, y, c)),
  "slightly darker": (page) => page.map((at, x, y, c) => Math.max(0, at(x, y, c) - 5)),
  "red and blue swapped": (page) => page.map((at, x, y, c) => at(x, y, 2 - c)),
  "half the resolution": (page) => page.map((at, x, y, c) => {
    const [left, top] = [x & ~1, y & ~1];
    return (at(left, top, c) + at(left + 1, top, c) + at(left, top + 1, c) + at(left + 1, top + 1, c)) / 4;
  }),
};

test("Should_RefuseTheFile_When_AScannedPageLostADetail", async ({ page }) => {
  test.setTimeout(60_000);
  const scan = await grainyScan();
  const engine = await Engine.load(await WebAssembly.compile(await readFile(wasmPath)));
  const shrunk = engine.shrink(scan, Strength.DRAIN).bytes;
  const copy = await withTempDir(async (dir) => raster(await writeTemp(dir, "shrunk.pdf", shrunk), dir, 100));
  const wrap = ({ width, height, data }) => simple({ pages: [(b) => ({
    content: "q 595 0 0 842 0 0 cm /Im Do Q",
    resources: `/XObject << /Im ${b.stream(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8 /ColorSpace /DeviceRGB`, data, { deflate: true })} 0 R >>`,
  })] }).bytes;
  expect(await compare(page, scan, wrap(copy), [1], Strength.DRAIN), "undamaged copy").toMatchObject({ ok: true });
  for (const [name, spoil] of Object.entries(DAMAGE)) {
    const verdict = await compare(page, scan, wrap(spoil(copy)), [1], Strength.DRAIN);
    if (process.env.SHOW_DIFFERENCES) console.log(name, JSON.stringify(verdict.pages[0]));
    expect.soft(verdict, name).toMatchObject({ ok: false, reason: "pixels" });
  }
});

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });

  test("Should_ShrinkAFile_When_TheNetworkIsOff", async ({ page, context }) => {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("html[data-ready]");
    await page.setInputFiles("#file", pdf(withPhoto));
    await page.getByRole("button", { name: "Shrink" }).click();
    await expect(page.locator("#result-title")).toContainText("→");
    // Only the site's own files may be stored.
    const stored = await page.evaluate(async () => {
      const urls = [];
      for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) urls.push(url);
      return { urls, databases: (await indexedDB.databases()).length, local: Object.keys(localStorage) };
    });
    expect(stored.urls.length).toBeGreaterThan(20);
    expect(stored.urls.filter((url) => url.startsWith("blob:") || url.endsWith(".pdf"))).toEqual([]);
    expect(stored.databases).toBe(0);
    expect(stored.local).toEqual([]);
  });
});

for (const [folder, lang, text] of [["", "en", "Choose PDF or photos"], ["pt-br/", "pt-BR", "Escolher PDF ou fotos"], ["es/", "es", "Elegir PDF o fotos"]]) {
  test(`Should_ServeACompletePage_When_LanguageIs_${lang}`, async ({ page, request, baseURL }) => {
    const site = "https://pagefang.com/";
    const html = await (await request.get(folder || "./")).text();
    expect(html).toContain(`>${text}</label>`);
    expect(html).not.toContain("{{");
    // The changelog may name the past.
    expect(html.replace(/<div data-changelog.*<\/div>/g, "")).not.toMatch(/vampdf|pdfang/i);
    await page.goto(folder || "./");
    await page.waitForSelector("html[data-ready]");
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", site + folder);
    await expect(page.locator("link[hreflang]")).toHaveCount(4);
    const linked = await page.locator("link[rel=icon], link[rel=apple-touch-icon], link[rel=manifest]").evaluateAll((all) => all.map((link) => link.href));
    const card = await page.locator('meta[property="og:image"]').getAttribute("content");
    expect(linked).toHaveLength(4);
    for (const url of [...linked, card.replace(site, baseURL)]) expect((await request.get(url)).ok(), url).toBe(true);
    await expect(page.locator("#about")).toContainText("MIT");
    await expect(page.locator('a[href="https://github.com/felipebossolani/pagefang"]').first()).toHaveAttribute("rel", "noopener");
    await page.setViewportSize({ width: 360, height: 740 });
    // Polled because the name takes a moment to reach its new size.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("Should_ShareOnlySizes_When_ResultIsShared", async ({ page }) => {
  await page.setInputFiles("#file", pdf(withPhoto, "divorce-agreement.pdf"));
  await page.getByRole("button", { name: "Shrink" }).click();
  await page.getByRole("button", { name: "Share the result" }).click();
  await expect(page.locator("#share")).toBeVisible();
  const card = await page.locator("#share-image").evaluate(async (image) => {
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight, alt: image.alt };
  });
  expect(card).toMatchObject({ width: 1200, height: 630 });
  expect(card.alt).toMatch(/^My PDF went from [\d.]+ [kM]B to [\d.]+ [kM]B \(\d+% smaller\).* by @felipebossolani$/);
  const post = new URL(await page.locator("#share-post").getAttribute("href"));
  expect([...post.searchParams]).toEqual([["text", card.alt], ["url", "https://pagefang.com/"]]);
  expect(await page.locator("#share").innerHTML()).not.toContain("divorce");
  const waiting = page.waitForEvent("download");
  await page.locator("#share-save").click();
  expect((await waiting).suggestedFilename()).toBe("pagefang.png");
});

test("Should_WarnFirst_When_TheFileIsLargeForTheDevice", async ({ page }) => {
  await page.setInputFiles("#file", pdf(withPhoto));
  await expect(page.locator("#notice-size")).toBeHidden();
  await page.getByRole("button", { name: "Choose another file" }).first().click();
  // Same document, reported as 301 MB: only the size decides the warning.
  await page.evaluate(() => Object.defineProperty(File.prototype, "size", { get: () => 301e6 }));
  await page.setInputFiles("#file", pdf(withPhoto));
  await expect(page.locator("#notice-size")).toContainText("300.0 MB");
  await expect(page.locator("#start")).toBeEnabled();
});

test("Should_ShowTheVersion_When_PageOpens", async ({ page }) => {
  const { version } = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8"));
  await expect(page.locator("footer .version")).toHaveText(`What's new (v${version})`);
});
