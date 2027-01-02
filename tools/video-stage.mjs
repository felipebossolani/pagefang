// A page to record: a pointer, files being dragged, captions, and a recorder. Movements are recorded in slow
// motion and sped up afterwards, which keeps them smooth on a busy machine.
import { execFile } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const FPS = 60;
const SLOW = 5;
// Everything scripted plays this much faster than it was timed.
const TEMPO = 1.2;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms * SLOW));
export const ffmpeg = (...args) => promisify(execFile)("ffmpeg", ["-y", "-v", "error", ...args]);

/** Opens the site with everything saved for offline use. `card` is the text of the last screen. */
export async function openStage(browser, { url, language, colorScheme, card = {} }) {
  const work = await mkdtemp(path.join(tmpdir(), "pagefang-video-"));
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, colorScheme, locale: language, serviceWorkers: "allow" });
  const page = await context.newPage();
  // Slow motion on a busy machine can pass the default 30 s.
  page.setDefaultTimeout(240_000);
  await page.goto(url);
  await page.waitForSelector("html[data-ready]");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);

  // Things only the video needs.
  await page.evaluate(({ by = "", made = "" }) => {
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
      '<div id="demo-kind" data-css="font-size:40px;font-stretch:62%;color:#b00d20"></div><div id="demo-name" data-css="margin-top:14px"></div><div id="demo-size" data-css="margin-top:8px;font-weight:600"></div>');
    add("demo-pointer", { position: "fixed", zIndex: 70, left: 0, top: 0 },
      '<svg width="26" height="36" viewBox="0 0 22 30"><path d="M2 2v21l5-4.6 3.4 8 3.9-1.7-3.4-7.8H18z" fill="#111" stroke="#fff" stroke-width="1.7"/></svg>');
    add("demo-caption", { position: "fixed", zIndex: 50, left: 0, right: 0, bottom: 0, padding: "18px 0 22px", background: "#0c090a", color: "#f3ebdd", textAlign: "center", font: "850 36px/1 Archivo", fontStretch: "70%", wordSpacing: ".06em", transform: "translateY(110%)", transition: "transform 260ms ease-out" });
    const end = add("demo-end", { position: "fixed", inset: 0, zIndex: 80, background: "#0c090a", visibility: "hidden" });
    const jaw = document.querySelector(".jaw").cloneNode(true);
    jaw.id = "demo-jaw";
    Object.assign(jaw.style, { position: "absolute", left: "110px", top: "104px", width: "1060px", animation: "none", transition: "transform 200ms ease-in", transform: "translateY(-50px)" });
    end.innerHTML = `<div data-css="position:absolute;left:110px;right:110px;top:300px;bottom:0;padding-top:128px;background:#f3ebdd;color:#17100f;text-align:center;font:900 56px/1 Archivo;font-stretch:65%;letter-spacing:-.005em">pagefang.com<div data-css="margin-top:26px;font-size:32px;font-weight:800;font-stretch:78%;letter-spacing:0">${made}</div><div data-css="margin-top:12px;color:#b00d20;font-size:32px;font-weight:800;font-stretch:78%;letter-spacing:0">${by}</div></div>`;
    end.append(jaw);
    // The page forbids inline styles, so they are applied through the DOM.
    for (const element of document.querySelectorAll("[data-css]")) element.style.cssText = element.dataset.css;
    window.demo = {
      caption(text, chapter) {
        const box = document.getElementById("demo-caption");
        if (text) {
          const label = document.createElement("span");
          label.textContent = chapter ?? "";
          label.style.cssText = chapter ? "color:#ff5a68;margin-right:.7em" : "";
          box.replaceChildren(label, text);
        }
        box.style.transform = text ? "none" : "translateY(110%)";
      },
      pointer(x, y) { document.getElementById("demo-pointer").style.transform = `translate(${x}px,${y}px)`; },
      file(x, y, opacity) {
        const box = document.getElementById("demo-file");
        box.style.transform = `translate(${x - 60}px,${y - 90}px) rotate(-5deg)`;
        box.style.opacity = opacity;
      },
      label(name, size, kind) {
        document.getElementById("demo-kind").textContent = kind;
        document.getElementById("demo-name").textContent = name;
        document.getElementById("demo-size").textContent = size;
      },
      end() {
        end.style.visibility = "visible";
        document.getElementById("demo-pointer").style.display = "none";
        requestAnimationFrame(() => requestAnimationFrame(() => { jaw.style.transform = "none"; }));
      },
    };
  }, card);

  let at = [1180, 560];
  const move = (x, y) => page.mouse.move(x, y).then(() => page.evaluate(([a, b]) => window.demo.pointer(a, b), [x, y]));
  async function glide(to, ms, each = async () => {}) {
    const from = at;
    const start = Date.now();
    for (let p = 0; p < 1; ) {
      p = Math.min(1, (Date.now() - start) / (ms * SLOW));
      const ease = p * p * (3 - 2 * p);
      at = [from[0] + (to[0] - from[0]) * ease, from[1] + (to[1] - from[1]) * ease - Math.sin(p * Math.PI) * 24];
      await move(...at);
      await each(p);
      await sleep(2);
    }
  }
  const middle = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  async function click(selector, ms = 400) {
    const [, y] = await middle(selector);
    if (y < 60 || y > 610) await scrollTo(selector, "center", 350);
    await glide(await middle(selector), ms);
    // The target can still be moving: aim again until it rests.
    for (let to = await middle(selector); Math.hypot(to[0] - at[0], to[1] - at[1]) > 2; to = await middle(selector)) await glide(to, 60);
    await sleep(90);
    await page.mouse.down();
    await sleep(60);
    await page.mouse.up();
  }
  async function scrollTo(selector, block, ms) {
    const [from, to] = await page.evaluate(([target, edge]) => {
      const box = document.querySelector(target).getBoundingClientRect();
      const top = scrollY + box.top - (edge === "center" ? (innerHeight - box.height) / 2 : 0);
      return [scrollY, Math.max(0, Math.min(top, document.documentElement.scrollHeight - innerHeight))];
    }, [selector, block]);
    const start = Date.now();
    for (let p = 0; p < 1; ) {
      p = Math.min(1, (Date.now() - start) / (ms * SLOW));
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), from + (to - from) * p * p * (3 - 2 * p));
    }
  }
  async function type(selector, text) {
    await click(selector);
    await page.keyboard.type(text, { delay: 70 * SLOW });
    await sleep(250);
  }
  /** Drags one element onto another. */
  async function drag(selector, target, ms = 700) {
    await glide(await middle(selector), 400);
    await page.mouse.down();
    await glide(await middle(target), ms);
    await sleep(150);
    await page.mouse.up();
  }
  const caption = (text, chapter) => page.evaluate(([value, name]) => window.demo.caption(value, name), [text, chapter]);
  /** `label` is what the dragged sheet says. */
  async function drop(files, label, ms = 800) {
    const size = (await Promise.all(files.map((file) => stat(file)))).reduce((sum, info) => sum + info.size, 0);
    const text = new Intl.NumberFormat(language, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(size / 1e6);
    await page.evaluate((said) => window.demo.label(...said), [label, `${text} MB`, files.every((file) => file.endsWith(".jpg")) ? "JPG" : "PDF"]);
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
    await page.setInputFiles("#file", files);
    await page.waitForSelector("#view-options:not([hidden])");
  }

  const frames = [];
  const writes = [];
  const marks = [];
  const session = await context.newCDPSession(page);
  await session.send("Animation.enable");
  await session.send("Animation.setPlaybackRate", { playbackRate: 1 / SLOW });
  session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    const file = path.join(work, `${String(frames.length).padStart(5, "0")}.jpg`);
    frames.push({ file, time: metadata.timestamp });
    writes.push(writeFile(file, Buffer.from(data, "base64")));
  });
  await move(...at);
  await session.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 1920, maxHeight: 1080 });

  // 1 is the speed a viewer sees, 0 leaves a part out, and `fit` makes a part last that many seconds.
  const speed = (value) => marks.push({ time: Date.now() / 1000, value: value * SLOW * TEMPO });
  const fit = (seconds) => marks.push({ time: Date.now() / 1000, seconds });

  async function save(video) {
    const end = Date.now() / 1000;
    await session.send("Page.stopScreencast");
    await Promise.all(writes);
    const parts = marks.map((mark, i) => ({ from: mark.time, to: marks[i + 1]?.time ?? end, value: mark.seconds ? ((marks[i + 1]?.time ?? end) - mark.time) / mark.seconds : mark.value })).filter(({ value }) => value);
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

    await ffmpeg(
      "-f", "concat", "-safe", "0", "-i", path.join(work, "list.txt"),
      "-vf", `fps=${FPS},scale=1920:1080:flags=lanczos:out_range=tv:out_color_matrix=bt709,format=yuv420p`, "-t", length.toFixed(3),
      "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "18", "-maxrate", "12M", "-bufsize", "24M",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", video,
    );
    console.log(`${path.basename(video)}: ${length.toFixed(1)} s, ${frames.length} frames recorded`);
  }
  async function close() {
    await context.close();
    await rm(work, { recursive: true, force: true });
  }
  return { page, context, sleep, glide, click, type, drag, drop, caption, scrollTo, move, speed, fit, save, close };
}
