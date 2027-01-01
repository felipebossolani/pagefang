// The browser must refuse every connection to another server, from the page and from its workers.
import { createServer } from "node:http";
import { expect, test } from "@playwright/test";

/** Tries every way a script has to send data out. Runs inside the page or a worker. */
async function callOut({ outside, modules = true }) {
  const quiet = (attempt) => Promise.resolve().then(attempt).catch(() => {});
  const url = (name) => `${outside}/${name}?document=secret`;
  await quiet(() => fetch(url("fetch"), { mode: "no-cors", method: "POST", body: "document" }));
  if (modules) await quiet(() => import(url("import")));
  await quiet(() => new Promise((done) => {
    const request = new XMLHttpRequest();
    request.onloadend = done;
    request.open("POST", url("xhr"));
    request.send("document");
  }));
  await quiet(() => new Promise((done) => {
    const socket = new WebSocket(url("socket").replace("http", "ws"));
    socket.onclose = socket.onerror = done;
  }));
  await quiet(() => new Promise((done) => {
    const source = new EventSource(url("events"));
    source.onerror = () => done(source.close());
  }));
  if (globalThis.document) {
    navigator.sendBeacon?.(url("beacon"), "document");
    for (const [tag, field] of [["img", "src"], ["script", "src"], ["iframe", "src"], ["video", "src"]]) {
      document.body.append(Object.assign(document.createElement(tag), { [field]: url(tag) }));
    }
    document.body.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: url("style") }));
    document.body.append(Object.assign(document.createElement("iframe"), { name: "answer" }));
    const form = Object.assign(document.createElement("form"), { action: url("form"), method: "post", target: "answer" });
    document.body.append(form);
    await quiet(() => form.submit());
  }
  await new Promise((done) => setTimeout(done, 1000));
}

let server, outside, seen;
test.beforeEach(async () => {
  seen = [];
  const note = (request) => seen.push(new URL(request.url, "http://x").pathname.slice(1));
  server = createServer((request, response) => {
    if (request.url !== "/") note(request);
    response.writeHead(200, { "Content-Type": "text/html", "Access-Control-Allow-Origin": "*" }).end("<body></body>");
  });
  server.on("upgrade", (request, socket) => { note(request); socket.destroy(); });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  outside = `http://127.0.0.1:${server.address().port}`;
});
test.afterEach(() => { server.closeAllConnections(); server.close(); });

test("Should_ReachTheServer_When_ThereIsNoPolicy", async ({ page }) => {
  // Without this control, a broken probe would look like a safe page.
  await page.goto(`${outside}/`);
  await page.evaluate(callOut, { outside });
  await expect.poll(() => seen).toEqual(expect.arrayContaining(["fetch", "xhr", "socket", "events", "beacon", "import", "img", "script", "iframe", "style", "form"]));
});

test("Should_BlockEveryConnection_When_ThePageCallsOut", async ({ page }) => {
  await page.goto("./");
  await page.waitForSelector("html[data-ready]");
  await page.evaluate(callOut, { outside });
  expect(seen).toEqual([]);
});

for (const script of ["worker.js", "../vendor/pdfjs/pdf.worker.min.mjs"]) {
  test(`Should_BlockEveryConnection_When_TheWorkerCallsOut_${script}`, async ({ page, browserName }) => {
    await page.goto("./");
    await page.waitForSelector("html[data-ready]");
    const started = page.waitForEvent("worker");
    await page.evaluate((url) => { window.probe = new Worker(new URL(url, document.querySelector("script[type=module]").src), { type: "module" }); }, script);
    // Firefox crashes when the test tool, not the worker, asks for a module. The page test covers that path.
    await (await started).evaluate(callOut, { outside, modules: browserName !== "firefox" });
    expect(seen).toEqual([]);
  });
}
