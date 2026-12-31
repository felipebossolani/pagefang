// Records the demo video from the real page: node tools/video.mjs [en|pt-BR|es]
// Needs ffmpeg and a built dist/. The page runs in real time; waiting is sped up afterwards.
import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { demoDocument } from "./demo-document.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(root, ".toolchain/browsers");
// Loaded late: Playwright reads the variable above when it is imported.
const { chromium } = await import("@playwright/test");

const language = process.argv[2] ?? "pt-BR";
const script = {
  en: { folder: "", file: "castles-by-moonlight.pdf", second: "contract.pdf", bite: "Drop a heavy PDF.", work: "It shrinks inside your browser.", compare: "Judge the quality before you download.", offline: "Internet off. It still works.", by: "by @felipebossolani", made: "Open source. Written in Blood." },
  "pt-BR": { folder: "pt-br/", file: "castelos-ao-luar.pdf", second: "contrato.pdf", bite: "Solte um PDF pesado.", work: "Ele encolhe dentro do seu navegador.", compare: "Veja a qualidade antes de baixar.", offline: "Internet desligada. Continua funcionando.", by: "por @felipebossolani", made: "Open source. Escrito em Blood." },
  es: { folder: "es/", file: "castillos-bajo-la-luna.pdf", second: "contrato.pdf", bite: "Suelta un PDF pesado.", work: "Se reduce dentro de tu navegador.", compare: "Mira la calidad antes de descargar.", offline: "Internet apagado. Sigue funcionando.", by: "por @felipebossolani", made: "Código abierto. Escrito en Blood." },
}[language];
if (!script) throw new Error(`unknown language ${language}`);

const FPS = 60;
const port = { en: 4191, "pt-BR": 4192, es: 4193 }[language];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const work = await mkdtemp(path.join(tmpdir(), "pdfang-video-"));
const media = path.join(root, "docs/media");
await mkdir(media, { recursive: true });
const server = spawn(process.execPath, [path.join(root, "tools/serve.mjs"), String(port)], { stdio: "ignore" });
const browser = await chromium.launch();
try {
  const files = { first: path.join(work, script.file), second: path.join(work, script.second) };
  await writeFile(files.first, await demoDocument(browser, language, 30));
  await writeFile(files.second, await demoDocument(browser, language, 6));

  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, colorScheme: "dark", locale: language, serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto(`http://localhost:${port}/${script.folder}`);
  await page.waitForSelector("html[data-ready]");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);

  // Things only the video needs: a pointer, the file being dragged, captions and the last card.
  await page.evaluate(({ by, made }) => {
    const add = (id, style, html = "") => {
      const element = document.createElement("div");
      element.id = id;
      element.innerHTML = html;
      Object.assign(element.style, { pointerEvents: "none" }, style);
      document.body.append(element);
      return element;
    };
    document.documentElement.style.scrollbarWidth = "none";
    add("demo-file", { position: "fixed", zIndex: 60, left: 0, top: 0, opacity: 0, width: "150px", height: "194px", padding: "16px", background: "#fff", color: "#17100f", boxShadow: "0 18px 50px rgb(0 0 0 / .55)", font: "800 17px/1.15 Archivo", overflowWrap: "anywhere" },
      '<div data-css="font-size:40px;font-stretch:62%;color:#b00d20">PDF</div><div id="demo-name" data-css="margin-top:14px"></div><div id="demo-size" data-css="margin-top:8px;font-weight:600"></div>');
    add("demo-pointer", { position: "fixed", zIndex: 70, left: 0, top: 0 },
      '<svg width="26" height="36" viewBox="0 0 22 30"><path d="M2 2v21l5-4.6 3.4 8 3.9-1.7-3.4-7.8H18z" fill="#111" stroke="#fff" stroke-width="1.7"/></svg>');
    add("demo-caption", { position: "fixed", zIndex: 50, left: 0, right: 0, bottom: 0, padding: "18px 0 22px", background: "#0c090a", color: "#f3ebdd", textAlign: "center", font: "850 40px/1 Archivo", fontStretch: "70%", wordSpacing: ".06em", transform: "translateY(110%)", transition: "transform 260ms ease-out" });
    const end = add("demo-end", { position: "fixed", inset: 0, zIndex: 80, background: "#0c090a", visibility: "hidden" });
    const jaw = document.querySelector(".jaw").cloneNode(true);
    jaw.id = "demo-jaw";
    Object.assign(jaw.style, { position: "absolute", left: "190px", top: "44px", width: "900px", animation: "none", transition: "transform 200ms ease-in", transform: "translateY(-50px)" });
    end.innerHTML = `<div data-css="position:absolute;left:110px;right:110px;top:300px;bottom:0;padding-top:128px;background:#f3ebdd;color:#17100f;text-align:center;font:900 56px/1 Archivo;font-stretch:65%;letter-spacing:-.005em">felipebossolani.github.io/pdfang<div data-css="margin-top:26px;font-size:32px;font-weight:800;font-stretch:78%;letter-spacing:0">${made}</div><div data-css="margin-top:12px;color:#b00d20;font-size:32px;font-weight:800;font-stretch:78%;letter-spacing:0">${by}</div></div>`;
    end.append(jaw);
    // The page forbids inline styles, so they are applied through the DOM.
    for (const element of document.querySelectorAll("[data-css]")) element.style.cssText = element.dataset.css;
    window.demo = {
      caption(text) {
        const box = document.getElementById("demo-caption");
        if (text) box.textContent = text;
        box.style.transform = text ? "none" : "translateY(110%)";
      },
      pointer(x, y) { document.getElementById("demo-pointer").style.transform = `translate(${x}px,${y}px)`; },
      file(x, y, opacity) {
        const box = document.getElementById("demo-file");
        box.style.transform = `translate(${x - 60}px,${y - 90}px) rotate(-5deg)`;
        box.style.opacity = opacity;
      },
      label(name, size) {
        document.getElementById("demo-name").textContent = name;
        document.getElementById("demo-size").textContent = size;
      },
      end() {
        end.style.visibility = "visible";
        document.getElementById("demo-pointer").style.display = "none";
        requestAnimationFrame(() => requestAnimationFrame(() => { jaw.style.transform = "none"; }));
      },
    };
  }, script);

  let at = [1180, 560];
  const move = (x, y) => page.mouse.move(x, y).then(() => page.evaluate(([a, b]) => window.demo.pointer(a, b), [x, y]));
  async function glide(to, ms, each = async () => {}) {
    const from = at;
    const start = Date.now();
    for (let p = 0; p < 1; ) {
      p = Math.min(1, (Date.now() - start) / ms);
      const ease = p * p * (3 - 2 * p);
      at = [from[0] + (to[0] - from[0]) * ease, from[1] + (to[1] - from[1]) * ease - Math.sin(p * Math.PI) * 24];
      await move(...at);
      await each(p);
      await sleep(8);
    }
  }
  const middle = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  async function click(selector, ms) {
    await glide(await middle(selector), ms);
    await sleep(90);
    await page.mouse.down();
    await sleep(60);
    await page.mouse.up();
  }
  const caption = (text) => page.evaluate((value) => window.demo.caption(value), text);
  async function dropFile(file, ms) {
    const { size } = await import("node:fs").then((fs) => fs.statSync(file));
    const label = new Intl.NumberFormat(language, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(size / 1e6);
    await page.evaluate(([name, text]) => window.demo.label(name, text), [path.basename(file), `${label} MB`]);
    at = [1330, 640];
    let hovering = false;
    await glide([640, 400], ms, async (p) => {
      await page.evaluate(([x, y]) => window.demo.file(x, y, 1), at);
      if (p > 0.6 && !hovering) {
        hovering = true;
        await page.evaluate(() => document.body.classList.add("dragging"));
      }
    });
    await sleep(220);
    await page.evaluate(() => {
      document.body.classList.remove("dragging");
      window.demo.file(0, 0, 0);
    });
    await page.setInputFiles("#file", file);
    await page.waitForSelector("#view-options:not([hidden])");
  }

  const frames = [];
  const writes = [];
  const session = await context.newCDPSession(page);
  session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    const file = path.join(work, `${String(frames.length).padStart(5, "0")}.jpg`);
    frames.push({ file, time: metadata.timestamp });
    writes.push(writeFile(file, Buffer.from(data, "base64")));
  });
  await move(...at);
  await session.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 1920, maxHeight: 1080 });

  const marks = [];
  const speed = (value) => marks.push({ time: Date.now() / 1000, value });

  // The heavy file goes in.
  speed(1);
  await caption(script.bite);
  await sleep(900);
  await dropFile(files.first, 1100);
  await caption(null);
  await sleep(850);
  await click("#start", 500);
  await caption(script.work);
  await page.waitForFunction(() => document.querySelector("#progress").value > 0.02);
  speed(1.6);
  await page.waitForFunction(() => document.querySelector("#progress").value === 1 || !document.querySelector("#progress").hasAttribute("value"), null, { timeout: 90_000 });
  speed(6);
  await page.waitForSelector("#compare canvas", { timeout: 90_000 });
  speed(1);
  await caption(null);
  await glide([1130, 420], 500);
  await sleep(1500);

  // Before and after, on a page with a picture and text.
  speed(0);
  await page.locator("#compare-page").selectOption("30");
  await sleep(900);
  speed(1);
  await caption(script.compare);
  await page.evaluate(() => document.querySelector(".compare-controls").scrollIntoView({ behavior: "smooth", block: "start" }));
  await sleep(750);
  const slider = await page.locator("#slider").boundingBox();
  const along = (share) => [slider.x + 8 + (slider.width - 16) * share, slider.y + slider.height / 2];
  await glide(along(0.5), 400);
  await page.mouse.down();
  await glide(along(0.95), 650);
  await glide(along(0.15), 850);
  await page.mouse.up();
  await sleep(200);

  // The network goes away; the page does not care.
  speed(0);
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator("#view-result .other-file").click();
  await sleep(300);
  await context.setOffline(true);
  await page.waitForSelector("#offline:not([hidden])");
  at = [1180, 560];
  await move(...at);
  await caption(script.offline);
  await sleep(300);
  speed(1);
  await sleep(1000);
  await dropFile(files.second, 700);
  await sleep(250);
  await click("#start", 350);
  await page.waitForSelector("#compare canvas", { timeout: 90_000 });
  await glide([1130, 420], 300);
  await sleep(1100);
  await page.evaluate(() => window.demo.end());
  await sleep(2600);
  const end = Date.now() / 1000;
  await session.send("Page.stopScreencast");
  await Promise.all(writes);

  const parts = marks.map((mark, i) => ({ from: mark.time, to: marks[i + 1]?.time ?? end, value: mark.value })).filter(({ value }) => value);
  const length = parts.reduce((sum, { from, to, value }) => sum + (to - from) / value, 0);
  const list = [];
  frames.forEach((frame, i) => {
    const from = i === 0 ? parts[0].from : frame.time;
    const to = Math.min(frames[i + 1]?.time ?? end, end);
    const shown = parts.reduce((sum, p) => sum + Math.max(0, Math.min(to, p.to) - Math.max(from, p.from)) / p.value, 0);
    if (shown > 0) list.push(`file '${frame.file}'\nduration ${shown.toFixed(6)}`);
  });
  list.push(list.at(-1).split("\n")[0]);
  await writeFile(path.join(work, "list.txt"), list.join("\n"));

  const video = path.join(media, `pdfang-${language}.mp4`);
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", path.join(work, "list.txt"),
    "-vf", `fps=${FPS},scale=1920:1080:flags=lanczos:out_range=tv:out_color_matrix=bt709,format=yuv420p`, "-t", length.toFixed(3),
    "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "18", "-maxrate", "12M", "-bufsize", "24M",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", video,
  ], { stdio: "inherit" });
  console.log(`${video}: ${length.toFixed(1)} s, ${frames.length} frames recorded`);
} finally {
  await browser.close();
  server.kill();
  await rm(work, { recursive: true, force: true });
}
