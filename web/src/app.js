import { Feature, Status, Strength } from "./engine.js";
import { number, preferredLanguage, size, t, useLanguage } from "./i18n.js";
import { JobError, runJob } from "./job.js";
import { comparePages, openPreview, renderPage } from "./preview.js";

const $ = (id) => document.getElementById(id);
const VIEWS = ["empty", "options", "work", "result", "error"];

const ENGINE_ERRORS = {
  [Status.ENCRYPTED]: "error.encrypted",
  [Status.NOT_PDF]: "error.notPdf",
  [Status.DAMAGED]: "error.damaged",
  [Status.LIMIT]: "error.limit",
  [Status.UNSUPPORTED]: "error.unsupported",
  [Status.VERIFY]: "error.verify",
};

// Everything about the open document. Replaced as a whole when another file is opened.
let current = null;
// Height of the page stack in pixels before anything is removed.
const FULL_STACK = 44;
const DROP_INTERVAL_MS = 140;
// Horizontal position of each fang, as a share of the width of the name.
const FANGS = [-0.15, 0.178];

// Redraws the texts that depend on values, after a language change.
let redraw = () => {};

class CheckError extends Error {
  constructor(key, values) {
    super(key);
    this.key = key;
    this.values = values;
  }
}

function show(view, focus) {
  for (const name of VIEWS) $(`view-${name}`).hidden = name !== view;
  document.body.dataset.view = view;
  focus?.focus();
}

function say(render) {
  redraw = render;
  render();
}

/** `share` is how much of the document is left, from 0 to 1. */
function setThickness(share) {
  document.body.style.setProperty("--thick", `${Math.max(4, Math.round(FULL_STACK * share))}px`);
}

let lastDrop = 0;
let fang = 0;
/** One drop per real saving, never more often than the eye can follow. */
function letDropFall() {
  const now = performance.now();
  if (now - lastDrop < DROP_INTERVAL_MS || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  lastDrop = now;
  const drop = document.createElement("span");
  drop.className = "drop";
  fang = 1 - fang;
  drop.style.setProperty("--side", FANGS[fang]);
  drop.addEventListener("animationend", () => drop.remove());
  $("fall").append(drop);
}

function announce(text) {
  $("status").textContent = text;
}

function releaseResult() {
  if (!current) return;
  current.abort?.abort();
  current.before?.destroy();
  current.after?.destroy();
  if (current.url) URL.revokeObjectURL(current.url);
  current.before = current.after = current.url = current.abort = null;
  $("download").removeAttribute("href");
  $("compare").replaceChildren();
}

function reset() {
  releaseResult();
  current = null;
  $("file").value = "";
  document.body.style.removeProperty("--thick");
  say(() => {});
  announce("");
  show("empty");
  $("file").focus();
}

function explain(error) {
  if (error instanceof CheckError) return [error.key, error.values];
  if (error instanceof JobError && error.reason === "engine") return [ENGINE_ERRORS[error.status] ?? "error.crash"];
  if (error instanceof JobError && error.reason === "timeout") return ["error.timeout"];
  return ["error.crash"];
}

function fail(error) {
  releaseResult();
  const [key, values] = explain(error);
  say(() => { $("error-body").textContent = t(key, values); });
  // A softer strength can pass the comparison that a stronger one failed.
  $("error-again").hidden = key !== "error.visual";
  show("error", $("error-title"));
}

async function open(file) {
  releaseResult();
  const mine = (current = { file });
  const abort = (mine.abort = new AbortController());
  say(() => { $("work-title").textContent = t("file.reading"); });
  $("work-saved").textContent = "";
  $("progress").removeAttribute("value");
  show("work", $("work-title"));
  try {
    const { report } = await runJob({ type: "inspect", file }, { signal: abort.signal });
    if (current !== mine) return;
    mine.report = report;
    showOptions();
  } catch (error) {
    if (current !== mine) return;
    if (error instanceof JobError && error.reason === "cancelled") reset();
    else fail(error);
  }
}

function showOptions() {
  const { file, report } = current;
  setThickness(1);
  $("file-name").textContent = file.name;
  $("notice-pdfa").hidden = !(report.flags & Feature.PDFA);
  say(() => {
    const key = report.pages === 1 ? "file.info.one" : "file.info";
    $("file-info").textContent = t(key, { size: size(file.size), pages: number(report.pages) });
  });
  show("options", $("file-name"));
}

function confirmSigned() {
  const dialog = $("signed");
  // Closing with Escape must mean "keep the original".
  dialog.returnValue = "keep";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "continue"), { once: true });
  });
}

async function start() {
  const mine = current;
  const allowSigned = Boolean(mine.report.flags & Feature.SIGNATURE);
  if (allowSigned && !(await confirmSigned())) return;
  const strength = Number(document.querySelector("input[name=strength]:checked").value);
  const abort = (mine.abort = new AbortController());
  announce("");
  let state = { done: 0, total: 0, imageBytesBefore: 0, imageBytesAfter: 0 };
  say(() => {
    const writing = state.total > 0 && state.done === state.total;
    $("work-title").textContent = state.total === 0
      ? t("file.reading")
      : writing ? t("work.writing") : t("work.shrinking", { done: number(state.done), total: number(state.total) });
    const saved = state.imageBytesBefore - state.imageBytesAfter;
    $("work-saved").textContent = saved > 0 ? t("work.saved", { size: size(saved) }) : "";
  });
  $("progress").value = 0;
  show("work", $("work-title"));
  try {
    const result = await runJob({ type: "shrink", file: mine.file, strength, allowSigned }, {
      signal: abort.signal,
      onProgress: (next) => {
        const saved = next.imageBytesBefore - next.imageBytesAfter;
        if (saved > state.imageBytesBefore - state.imageBytesAfter) letDropFall();
        setThickness(1 - saved / mine.file.size);
        state = next;
        $("progress").value = state.total ? state.done / state.total : 1;
        redraw();
      },
    });
    if (result.bytes === null) return showLean();
    say(() => { $("work-title").textContent = t("work.checking"); });
    $("progress").removeAttribute("value");
    const blob = new Blob([result.bytes], { type: "application/pdf" });
    const pages = await check(mine, blob, result, strength, abort.signal);
    if (current !== mine || abort.signal.aborted) return;
    await showResult(blob, result, pages);
  } catch (error) {
    if (current !== mine) return;
    if (abort.signal.aborted) {
      releaseResult();
      showOptions();
      announce(t("work.cancelled"));
    } else {
      fail(error);
    }
  }
}

/** The last gate before a download: draws sampled pages of both files and compares them. */
async function check(mine, blob, { report, tally }, strength, signal) {
  try {
    mine.before = await openPreview(mine.file);
    mine.after = await openPreview(blob);
  } catch {
    throw new CheckError("error.preview");
  }
  const sample = new Set([1, tally.mostChangedPage || 1, report.pages]);
  const numbers = [...sample].sort((a, b) => a - b);
  let verdict;
  try {
    verdict = await comparePages(mine.before.pdf, mine.after.pdf, numbers, strength, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    throw new CheckError("error.preview");
  }
  if (verdict.ok) return numbers;
  if (verdict.reason === "unreadable") throw new CheckError("error.unreadable");
  if (verdict.reason === "pages") throw new CheckError("error.verify");
  const page = verdict.reason === "pixels" ? verdict.pages.at(-1).number : numbers[verdict.pages.length];
  throw new CheckError("error.visual", { page: number(page) });
}

function showLean() {
  $("evidence").hidden = $("download").hidden = true;
  $("result-images").textContent = "";
  say(() => {
    $("result-title").textContent = t("result.lean");
    $("result-body").textContent = t("result.lean.body");
  });
  show("result", $("result-title"));
}

async function showResult(blob, { report, tally }, pages) {
  const { file } = current;
  current.url = URL.createObjectURL(blob);
  setThickness(blob.size / file.size);
  $("download").href = current.url;
  $("download").download = `${file.name.replace(/\.pdf$/i, "")}-pdfang.pdf`;
  $("evidence").hidden = $("download").hidden = false;
  $("compare-page").replaceChildren(...pages.map((page) => new Option(String(page), String(page))));
  if (tally.mostChangedPage) $("compare-page").value = String(tally.mostChangedPage);
  say(() => {
    const percent = number(1 - blob.size / file.size, { style: "percent", maximumFractionDigits: 0 });
    const now = document.createElement("span");
    now.className = "now";
    now.textContent = `→ ${size(blob.size)}`;
    $("result-title").replaceChildren(`${size(file.size)} `, now);
    $("result-body").textContent = t("result.percent", { percent });
    $("result-images").textContent = tally.images
      ? t("result.images", { changed: number(tally.imagesChanged), total: number(tally.images) })
      : "";
    $("check-visual").textContent = pages.length === report.pages
      ? t("checks.visual.all")
      : t("checks.visual", { pages: pages.map((page) => number(page)).join(", ") });
  });
  show("result", $("result-title"));
  await drawComparison();
}

async function drawComparison() {
  const mine = current;
  const page = Number($("compare-page").value);
  const density = window.devicePixelRatio || 1;
  const canvases = await Promise.all([mine.before, mine.after].map(({ pdf }) => renderPage(pdf, page, 96 * density)));
  if (current !== mine || Number($("compare-page").value) !== page) return;
  const sheet = document.createElement("div");
  sheet.className = "pages";
  for (const canvas of canvases) canvas.style.width = `${canvas.width / density}px`;
  sheet.append(...canvases);
  $("compare").replaceChildren(sheet);
  moveSlider();
}

function moveSlider() {
  $("compare").style.setProperty("--cut", `${$("slider").value}%`);
}

function pick(files) {
  if (files.length > 0) open(files[0]);
}

$("file").addEventListener("change", (event) => pick(event.target.files));
$("start").addEventListener("click", start);
$("cancel").addEventListener("click", () => current?.abort?.abort());
for (const button of document.querySelectorAll(".again")) {
  button.addEventListener("click", () => {
    releaseResult();
    showOptions();
  });
}
$("slider").addEventListener("input", moveSlider);
$("compare-page").addEventListener("change", drawComparison);
for (const button of document.querySelectorAll(".other-file")) button.addEventListener("click", reset);
async function switchLanguage(next, options) {
  await useLanguage(next, options);
  for (const button of document.querySelectorAll("[data-language]")) {
    button.setAttribute("aria-pressed", String(button.dataset.language === next));
  }
  redraw();
}
for (const button of document.querySelectorAll("[data-language]")) {
  button.addEventListener("click", () => switchLanguage(button.dataset.language, { remember: true }));
}
addEventListener("dragover", (event) => {
  event.preventDefault();
  document.body.classList.add("dragging");
});
addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) document.body.classList.remove("dragging");
});
addEventListener("drop", (event) => {
  event.preventDefault();
  document.body.classList.remove("dragging");
  if (!$("signed").open) pick(event.dataTransfer.files);
});

await switchLanguage(preferredLanguage());
document.querySelector(`input[name=strength][value="${Strength.BITE}"]`).checked = true;
document.documentElement.dataset.ready = "true";

const showConnection = () => { $("offline").hidden = navigator.onLine; };
addEventListener("online", showConnection);
addEventListener("offline", showConnection);
showConnection();
// Private windows can refuse this. The page then simply needs a network.
navigator.serviceWorker?.register(new URL("../sw.js", import.meta.url)).catch(() => {});
