import { Feature, Status, Strength } from "./engine.js";
import { ROOT, currentLanguage, number, preferredLanguage, size, t, useLanguage } from "./i18n.js";
import { feedbackDetails, issueUrl } from "./feedback.js";
import { JobError, runJob } from "./job.js";
import { MergeList } from "./merge.js";
import { Organizer } from "./organize.js";
import { everyPages, imageOutputs, lossWasAnnounced, lossesOf, outputName, parseLimit, parseRanges, photoName, splitOutputs } from "./pages.js";
import { comparePages, comparePairs, comparePhoto, openPreview, pageImage, renderPage } from "./preview.js";
import { postUrl, shareCard, shareText } from "./share.js";
import { crc32, zip } from "./zip.js";

const $ = (id) => document.getElementById(id);
const TOOLS = ["shrink", "merge", "split", "organize", "images"];
/** Tried in this order to fit a limit. */
const GENTLEST_FIRST = [["nibble", Strength.NIBBLE], ["bite", Strength.BITE], ["drain", Strength.DRAIN]];
/** Most pages drawn and compared as images in one job. The engine itself compares all of them. */
const MAX_SAMPLE = 8;
/** Above these, the page warns first. How they were chosen is in docs/benchmarks.md. */
const LARGE = { phone: 50e6, desktop: 300e6 };
/** More images than this are not offered to the system's share sheet, which would refuse or stall. */
const MAX_SHARED = 10;
const VIEWS = ["empty", "options", "work", "result", "error"];

const ENGINE_ERRORS = {
  [Status.ENCRYPTED]: "error.encrypted",
  [Status.NOT_PDF]: "error.notPdf",
  [Status.DAMAGED]: "error.damaged",
  [Status.LIMIT]: "error.limit",
  [Status.UNSUPPORTED]: "error.unsupported",
  [Status.VERIFY]: "error.verify",
  [Status.PHOTO]: "error.photo",
};

// The open files ({ items: [{ file, report, range, photo }], tool }) and the running job. Replaced as
// a whole when other files are opened. An item made from a photo keeps the original as `photo`. When
// only photos are open, `photos` lists them and `items` holds one document with a page for each.
// An item that was protected keeps the original as `locked`, and `file` is the same without protection.
let current = null;
// Height of the page stack in pixels before anything is removed.
const FULL_STACK = 44;
const DROP_INTERVAL_MS = 140;
// Horizontal position of each fang, as a share of the width of the name.
const FANGS = [-0.0414, 0.1738];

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
  if (view !== "error") failure = "";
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
  current.before = current.after = current.url = current.abort = current.result = current.shared = null;
  $("send").hidden = true;
  closeShare();
  $("download").removeAttribute("href");
  $("compare").replaceChildren();
}

function reset() {
  releaseResult();
  organizer.close();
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

/** The text key of the last failure, for a report. Empty while nothing has failed. */
let failure = "";
const isShrink = () => current?.tool === "shrink";

/** `canRetry` is true when the files are open and other options may work. */
function fail(error, { canRetry = false, name } = {}) {
  releaseResult();
  const [key, values] = explain(error);
  failure = key;
  const softer = key === "error.visual" && isShrink();
  say(() => {
    const merging = key === "error.unsupported" && current?.tool === "merge" && !name;
    const reason = t(merging ? "error.unsupported.merge" : key, values) + (softer ? ` ${t("error.visual.softer")}` : "");
    $("error-body").textContent = name ? t("error.file", { name, reason }) : reason;
    $("error-again").textContent = t(isShrink() ? "action.again" : "action.back");
  });
  // For Shrink, only a softer strength can help, and only with this error.
  $("error-again").hidden = !(softer || (canRetry && !isShrink()));
  show("error", $("error-title"));
}

/** Reads each file. Returns { items, problems }; throws only when cancelled. */
async function inspectFiles(files, signal) {
  const items = [];
  const problems = [];
  for (const file of files) {
    try {
      const { report, made, locked } = await runJob({ type: "inspect", file }, { signal });
      if (locked) items.push({ file: new File([made], file.name, { type: "application/pdf" }), report, range: "", locked: file });
      else items.push(made
        ? { file: new File([made], photoName(file.name), { type: "application/pdf" }), report, range: "", photo: file }
        : { file, report, range: "" });
    } catch (error) {
      if (error instanceof JobError && error.reason === "cancelled") throw error;
      problems.push({ file, error });
    }
  }
  return { items, problems };
}

function showProblems(problems) {
  $("add-problem").textContent = problems.map(({ file, error }) => t("error.file", { name: file.name, reason: t(...explain(error)) })).join(" ");
}

/** One document with a page for each photo. */
async function joinPhotos(photos, signal) {
  if (photos.length === 1) return { ...photos[0], photo: undefined };
  const name = photoName(photos[0].photo.name, `-${photos.length}`);
  const picks = photos.map((_, source) => ({ source, page: 0 }));
  const [{ bytes, report }] = await runJob({ type: "combine", files: photos.map(({ file }) => file), outputs: [{ name, picks }], keep: false }, { signal });
  if (report.pages !== photos.length) throw new CheckError("error.verify");
  return { file: new File([bytes], name, { type: "application/pdf" }), report, range: "" };
}

async function open(files, tool) {
  releaseResult();
  organizer.close();
  const mine = (current = { items: [], tool: tool ?? document.documentElement.dataset.tool });
  if (!TOOLS.includes(mine.tool)) mine.tool = "shrink";
  const abort = (mine.abort = new AbortController());
  say(() => { $("work-title").textContent = t("file.reading"); });
  $("work-saved").textContent = "";
  $("progress").removeAttribute("value");
  show("work", $("work-title"));
  try {
    const { items, problems } = await inspectFiles(files, abort.signal);
    if (current !== mine) return;
    if (items.length === 0) return fail(problems[0].error, { name: files.length > 1 ? problems[0].file.name : undefined });
    if (items.every(({ photo }) => photo)) {
      const joined = await joinPhotos(items, abort.signal);
      if (current !== mine) return;
      Object.assign(mine, { tool: "photos", photos: items, items: [joined] });
    } else {
      mine.items = items;
      if (files.length > 1) mine.tool = "merge";
    }
    showOptions();
    showProblems(problems);
  } catch (error) {
    if (current !== mine) return;
    if (abort.signal.aborted) reset();
    else fail(error);
  }
}

/** Adds files to the merge list, or photos to the photo pages, without leaving them. */
async function add(files) {
  const mine = current;
  const abort = (mine.abort = new AbortController());
  announce(t("file.reading"));
  $("start").disabled = true;
  try {
    const { items, problems } = await inspectFiles(files, abort.signal);
    if (current !== mine) return;
    if (mine.photos) {
      const fresh = items.filter(({ photo }) => photo);
      if (fresh.length > 0) {
        const joined = await joinPhotos([...mine.photos, ...fresh], abort.signal);
        if (current !== mine) return;
        mine.photos.push(...fresh);
        mine.items = [joined];
        organizer.extend(joined.file, joined.report.pages);
      }
      announce("");
      describeOptions();
      showProblems(problems);
      if (fresh.length < items.length) $("add-problem").append(" ", t("photos.only"));
      return;
    }
    mine.items.push(...items);
    announce("");
    showOptions({ focus: false });
    showProblems(problems);
  } catch (error) {
    // When cancelled, another file was opened or the page was reset.
    if (current === mine && !abort.signal.aborted) fail(error, { canRetry: true });
  }
}

function showOptions({ focus = true } = {}) {
  setThickness(1);
  $("add-problem").textContent = "";
  chooseTool(current.tool);
  say(describeOptions);
  show("options", focus ? $("file-name") : undefined);
}

/** Shows the field of the chosen way to split. Firefox can restore a choice after a reload, with no event. */
function showSplitDetail() {
  const way = document.querySelector("input[name=split]:checked").value;
  for (const detail of document.querySelectorAll("#tool-split .detail")) detail.hidden = detail.dataset.for !== way;
}

function chooseTool(tool) {
  current.tool = tool;
  const photos = tool === "photos";
  // Photos are pages to put in order, so they use the same grid as Organize.
  const panel = photos ? "organize" : tool;
  $("tools").hidden = photos;
  if (!photos) document.querySelector(`input[name=tool][value=${tool}]`).checked = true;
  for (const name of TOOLS) $(`tool-${name}`).hidden = name !== panel;
  $("organize-help").hidden = photos;
  $("photos-add").hidden = !photos;
  if (tool === "merge") mergeList.show(current.items);
  if (tool === "split") showSplitDetail();
  if (panel === "organize" && organizer.file !== current.items[0].file) {
    organizer.open(current.items[0].file, current.items[0].report.pages);
  }
}

const listOf = (keys) => new Intl.ListFormat(currentLanguage()).format(keys.map((key) => t(key)));
/** What the person chose. Sizes and comparisons always use it. */
const original = ({ file, locked }) => locked ?? file;
const hasLocked = () => current.items.some(({ locked }) => locked);
/** Everything that will not reach the output, as text keys. */
const lossKeys = () => [...lossesOf(current.tool, allFlags(), isTrimmed()), ...(hasLocked() ? ["loss.limits"] : [])];
const allFlags = () => current.items.reduce((flags, { report }) => flags | report.flags, 0);
/** True when some page of the open files will not be in the output. */
const isTrimmed = () => ({
  split: true,
  merge: current.items.some(({ range }) => range.trim() !== ""),
  organize: Boolean(organizer.list?.trimmed),
}[current.tool] ?? false);

/** Every text of the options that depends on the files, the tool or the language. */
function describeOptions() {
  if (!current?.items.length) return;
  const { items, tool } = current;
  const [{ file }] = items;
  const several = items.length > 1;
  $("file-name").textContent = several
    ? t("merge.count", { files: number(items.length) })
    : current.photos?.length > 1 ? t("photos.count", { photos: number(current.photos.length) }) : (current.photos?.[0].photo ?? file).name;
  const pages = items.reduce((sum, item) => sum + item.report.pages, 0);
  const bytes = items.reduce((sum, item) => sum + original(item).size, 0);
  $("file-info").textContent = t(pages === 1 ? "file.info.one" : "file.info", { size: size(bytes), pages: number(pages) });
  for (const input of document.querySelectorAll("input[name=tool]")) input.disabled = several && input.value !== "merge";
  $("tools-one").hidden = !several;
  const limit = matchMedia("(pointer: coarse)").matches ? LARGE.phone : LARGE.desktop;
  $("notice-size").hidden = bytes <= limit;
  $("notice-size").textContent = t("notice.size", { size: size(limit) });
  $("notice-pdfa").hidden = !(allFlags() & Feature.PDFA);
  $("start").textContent = t(`action.${tool}`);
  $("start").disabled = tool === "organize" && !organizer.list?.changed;
  const losses = lossKeys();
  $("losses").hidden = losses.length === 0 || (tool === "merge" && !several);
  $("losses").textContent = losses.length ? t(tool === "images" ? "loss.title.images" : "loss.title", { list: listOf(losses) }) : "";
  $("deleted").hidden = !(tool === "organize" && organizer.list?.trimmed);
}

function relabel() {
  if (current?.tool === "merge") mergeList.refresh();
  if (["organize", "photos"].includes(current?.tool)) organizer.refresh();
}

/** `id` is "signed" or "locked". True when the person chose to go on. */
function confirmWith(id) {
  const dialog = $(id);
  // Closing with Escape must mean "keep the original".
  dialog.returnValue = "keep";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "continue"), { once: true });
  });
}

function refuseInput(input, text) {
  input?.setAttribute("aria-invalid", "true");
  input?.focus();
  $("add-problem").textContent = text;
  return null;
}

const wrongPages = (input, { file, report }) => refuseInput(input, t("pages.invalid", { name: file.name, pages: number(report.pages) }));

/** The limit typed for a tool, in bytes. Null, with a message on the page, when there is nothing to do with it. */
function limitFor(tool) {
  const file = original(current.items[0]);
  const input = $(`${tool}-limit`);
  input.removeAttribute("aria-invalid");
  $("add-problem").textContent = "";
  const limit = parseLimit(input.value, $(`${tool}-unit`).value);
  if (!limit) return refuseInput(input, t("limit.invalid"));
  if (file.size <= limit) return refuseInput(null, t("limit.fits", { size: size(file.size), limit: size(limit) }));
  return limit;
}

/** Turns the options into engine work: { outputs: [{ name, picks }], keep }. Null when they are not valid. */
function plan() {
  const { items, tool } = current;
  const [{ file, report }] = items;
  for (const input of document.querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
  $("add-problem").textContent = "";
  if (tool === "organize") return { keep: true, outputs: [{ name: outputName(file.name, "pagefang"), picks: organizer.list.items }] };
  if (tool === "photos") {
    return { keep: false, outputs: [{ name: file.name, picks: organizer.list.items }] };
  }
  if (tool === "merge") {
    if (items.length < 2) return refuseInput(null, t("merge.need"));
    const picks = [];
    for (const [source, item] of items.entries()) {
      const ranges = item.range.trim() ? parseRanges(item.range, item.report.pages) : everyPages(item.report.pages, item.report.pages);
      if (!ranges?.length) return wrongPages(item.input, item);
      for (const page of ranges.flat()) picks.push({ source, page });
    }
    return { keep: false, outputs: [{ name: outputName(file.name, "merged"), picks }] };
  }
  const way = document.querySelector("input[name=split]:checked").value;
  if (way === "fit") {
    const limit = limitFor("split");
    return limit && { keep: false, limit };
  }
  if (way === "single") return { keep: false, outputs: splitOutputs(file.name, everyPages(report.pages, 1)) };
  const input = $(way === "every" ? "split-size" : "split-ranges");
  let groups = way === "every" ? everyPages(report.pages, input.valueAsNumber) : parseRanges(input.value, report.pages);
  if (!groups?.length) return wrongPages(input, items[0]);
  if (way === "ranges" && $("split-together").checked) groups = [groups.flat()];
  return { keep: false, outputs: splitOutputs(file.name, groups) };
}

async function start() {
  const mine = current;
  const strength = document.querySelector("input[name=strength]:checked").value;
  if (mine.tool === "images") return startImages(mine);
  const limit = isShrink() && strength === "fit" ? limitFor("shrink") : undefined;
  const work = isShrink() ? null : plan();
  if (limit === null || (!isShrink() && !work)) return;
  const allowSigned = Boolean(allFlags() & Feature.SIGNATURE);
  if (hasLocked() && !(await confirmWith("locked"))) return;
  if (current !== mine) return;
  if (allowSigned && !(await confirmWith("signed"))) return;
  if (current !== mine) return;
  await (work ? startPages(mine, work, allowSigned) : startShrink(mine, allowSigned, Number(strength), limit));
}

function stopped(mine, abort, error) {
  if (current !== mine) return;
  if (abort.signal.aborted) {
    releaseResult();
    showOptions();
    announce(t("work.cancelled"));
  } else {
    const culprit = mine.items.length > 1 ? mine.items[error?.source]?.file.name : undefined;
    fail(error, { canRetry: true, name: culprit });
  }
}

/** Cuts the file into parts of at most `limit` bytes. Returns { outputs, built }. */
async function buildParts(mine, limit, allowSigned, signal) {
  const [{ file, report }] = mine.items;
  let done = 0;
  say(() => { $("work-title").textContent = t("work.fitting", { done: number(done), total: number(report.pages) }); });
  $("progress").value = 0;
  const { parts, tooBig } = await runJob({ type: "fit", file, limit, allowSigned }, {
    signal,
    onProgress: (state) => {
      done = state.done + 1;
      $("progress").value = state.done / state.total;
      redraw();
    },
  });
  if (tooBig) throw new CheckError("error.page", { page: number(tooBig.page + 1), size: size(tooBig.size), limit: size(limit) });
  const complete = parts.flatMap(({ pages }) => pages).every((page, i) => page === i) && parts.every(({ bytes }) => bytes.byteLength <= limit);
  if (!complete || parts.reduce((sum, { pages }) => sum + pages.length, 0) !== report.pages) throw new CheckError("error.verify");
  const outputs = splitOutputs(file.name, parts.map(({ pages }) => pages));
  return { outputs, built: parts.map((part, i) => ({ ...part, name: outputs[i].name })) };
}

/** Merge, split, organize and photos. */
async function startPages(mine, { outputs, keep, limit }, allowSigned) {
  const { tool, items } = mine;
  const flags = allFlags();
  const trimmed = isTrimmed();
  const losses = lossKeys();
  const abort = (mine.abort = new AbortController());
  announce("");
  let done = 0;
  let built;
  $("work-saved").textContent = "";
  show("work", $("work-title"));
  try {
    if (limit) {
      ({ outputs, built } = await buildParts(mine, limit, allowSigned, abort.signal));
    } else {
      say(() => {
        $("work-title").textContent = outputs.length === 1 ? t("work.building") : t("work.building.many", { done: number(done), total: number(outputs.length) });
      });
      if (outputs.length === 1) $("progress").removeAttribute("value");
      else $("progress").value = 0;
      built = await runJob({ type: "combine", files: items.map(({ file }) => file), outputs, keep, allowSigned }, {
        signal: abort.signal,
        onProgress: (state) => {
          done = state.done;
          if (outputs.length > 1) $("progress").value = done / state.total;
          redraw();
        },
      });
    }
    const complete = built.length === outputs.length && built.every(({ report }, i) => report.pages === outputs[i].picks.length);
    if (!complete || !built.every(({ report }) => lossWasAnnounced(tool, flags, report.flags, trimmed))) throw new CheckError("error.verify");
    say(() => { $("work-title").textContent = t("work.checking"); });
    $("progress").removeAttribute("value");
    const sampled = await checkPages(mine, built, outputs, abort.signal);
    if (current !== mine || abort.signal.aborted) return;
    showPagesResult(built, outputs, losses, sampled, trimmed);
  } catch (error) {
    stopped(mine, abort, error);
  }
}

/** Pages as image files. They are drawn by PDF.js, not by the engine. */
async function startImages(mine) {
  const [item] = mine.items;
  const input = $("image-pages");
  input.removeAttribute("aria-invalid");
  $("add-problem").textContent = "";
  const ranges = input.value.trim() ? parseRanges(input.value, item.report.pages) : everyPages(item.report.pages, item.report.pages);
  if (!ranges?.length) return wrongPages(input, item);
  const type = document.querySelector("input[name=image-type]:checked").value;
  const dpi = Number(document.querySelector("input[name=image-dpi]:checked").value);
  const outputs = imageOutputs(item.file.name, ranges.flat(), type === "image/png" ? "png" : "jpg");
  if (hasLocked() && !(await confirmWith("locked"))) return;
  if (current !== mine) return;
  const losses = lossKeys();
  const abort = (mine.abort = new AbortController());
  let done = 0;
  announce("");
  say(() => { $("work-title").textContent = t("work.drawing", { done: number(Math.min(done + 1, outputs.length)), total: number(outputs.length) }); });
  $("work-saved").textContent = "";
  $("progress").value = 0;
  show("work", $("work-title"));
  let preview;
  try {
    preview = await openPreview(original(item)).catch(() => { throw new CheckError("error.draw"); });
    if (preview.pdf.numPages !== item.report.pages) throw new CheckError("error.draw");
    const images = [];
    let reduced = 0;
    let sharpened = 0;
    for (const { name, page } of outputs) {
      abort.signal.throwIfAborted();
      const save = (kind) => pageImage(preview.pdf, page + 1, dpi, kind).catch(() => { throw new CheckError("error.draw.page", { page: number(page + 1) }); });
      let made = await save(type);
      // Safari blurs small colored text in every JPG. A PNG keeps it.
      const sharper = type === "image/jpeg" && made.reason === "pixels";
      if (sharper) made = await save("image/png");
      if (made.reason === "unreadable") throw new CheckError("error.unreadable");
      if (!made.ok) throw new CheckError("error.draw.page", { page: number(page + 1) });
      if (made.reduced) reduced++;
      if (sharper) sharpened++;
      images.push({ name: sharper ? name.replace(/jpg$/, "png") : name, bytes: made.blob, crc: outputs.length > 1 ? crc32(new Uint8Array(await made.blob.arrayBuffer())) : 0 });
      done = images.length;
      $("progress").value = done / outputs.length;
      redraw();
    }
    if (current !== mine || abort.signal.aborted) return;
    showImages(images, losses, { reduced, sharpened }, item.file.name);
  } catch (error) {
    stopped(mine, abort, error);
  } finally {
    preview?.destroy();
  }
}

function showImages(images, losses, { reduced, sharpened }, fileName) {
  const many = images.length > 1;
  const blob = many ? zip(images) : images[0].bytes;
  offer(blob, many ? outputName(fileName, "images", "zip") : images[0].name);
  current.shared = { files: images.length <= MAX_SHARED ? images.map(({ name, bytes }) => new File([bytes], name, { type: bytes.type })) : [] };
  $("evidence").hidden = $("download").hidden = $("left-out").hidden = false;
  $("comparison").hidden = $("share-open").hidden = $("shrink-next").hidden = true;
  $("send").hidden = current.shared.files.length === 0 || !navigator.canShare?.(current.shared);
  $("result-limit").hidden = reduced + sharpened === 0;
  $("result-images").textContent = "";
  say(() => {
    $("result-title").textContent = t(many ? "result.pictures" : "result.pictures.one", { images: number(images.length) });
    $("result-body").textContent = t("result.ready", { size: size(blob.size) });
    $("result-limit").textContent = [["result.reduced", reduced], ["result.sharpened", sharpened]]
      .filter(([, count]) => count > 0).map(([key, count]) => t(key, { count: number(count) })).join(" ");
    $("download").textContent = t(many ? "action.download.zip" : "action.download.image");
    document.querySelector("#view-result .again").textContent = t("action.back");
    $("check-structure").textContent = t("checks.images");
    $("check-pages").textContent = t("checks.order");
    $("check-features").textContent = t("checks.images.original");
    $("check-visual").textContent = t("checks.images.drawn");
    $("left-out").textContent = t("loss.done.images", { list: listOf(losses) });
  });
  show("result", $("result-title"));
}

/** Draws a sample of the new pages and of the pages they came from, and compares them. */
async function checkPages(mine, built, outputs, signal) {
  const all = outputs.flatMap(({ picks }, output) => picks.map((pick, i) => ({ source: 0, turn: 0, ...pick, output, number: i + 1 })));
  // The first and last pages, the first page of each file, and turned pages say the most.
  const telling = all.filter((pick, i) => i === 0 || i === all.length - 1 || pick.source !== all[i - 1].source || pick.output !== all[i - 1].output || pick.turn !== 0);
  const count = Math.min(MAX_SAMPLE, telling.length);
  const sample = Array.from({ length: count }, (_, i) => telling[Math.round((i * (telling.length - 1)) / Math.max(1, count - 1))]);
  const opened = new Map();
  const preview = async (key, blob) => {
    if (!opened.has(key)) opened.set(key, await openPreview(blob));
    return opened.get(key).pdf;
  };
  try {
    const pairs = [];
    for (const { source, page, turn, output, number: position } of sample) {
      signal.throwIfAborted();
      pairs.push({
        before: await preview(`source ${source}`, original(mine.items[source])),
        from: page + 1,
        turn,
        after: await preview(`output ${output}`, new Blob([built[output].bytes])),
        number: position,
      });
    }
    const verdict = await comparePairs(pairs, Strength.NIBBLE, signal);
    if (verdict.ok) {
      // The pages match their source. Now the source must match the photo it was made from.
      for (const [i, { source, page }] of sample.entries()) {
        const item = mine.photos?.[page] ?? mine.items[source];
        if (!item.photo) continue;
        signal.throwIfAborted();
        if (!(await comparePhoto(item.photo, item.file)).ok) throw new CheckError("error.visual", { page: number(pairs[i].number) });
      }
      return sample.length;
    }
    if (verdict.reason === "unreadable") throw new CheckError("error.unreadable");
    const at = verdict.reason === "pixels" ? verdict.pages.length - 1 : verdict.pages.length;
    throw new CheckError("error.visual", { page: number(pairs[at].number) });
  } catch (error) {
    if (signal.aborted || error instanceof CheckError) throw error;
    throw new CheckError("error.preview");
  } finally {
    for (const { destroy } of opened.values()) destroy();
  }
}

function showPagesResult(built, outputs, losses, sampled, trimmed) {
  const { items, tool } = current;
  const many = built.length > 1;
  const blob = many
    ? zip(built.map(({ name, bytes, crc }) => ({ name, bytes, crc })))
    : new Blob([built[0].bytes], { type: "application/pdf" });
  const total = outputs.reduce((sum, { picks }) => sum + picks.length, 0);
  offer(blob, many ? outputName(items[0].file.name, "split", "zip") : outputs[0].name);
  $("evidence").hidden = $("download").hidden = false;
  $("comparison").hidden = $("share-open").hidden = $("result-limit").hidden = true;
  $("shrink-next").hidden = many;
  $("result-images").textContent = "";
  $("left-out").hidden = losses.length === 0;
  say(() => {
    $("result-title").textContent = many
      ? t("result.files", { files: number(built.length) })
      : t(total === 1 ? "result.pages.one" : "result.pages", { pages: number(total) });
    $("result-body").textContent = t("result.ready", { size: size(blob.size) });
    $("download").textContent = t(many ? "action.download.zip" : "action.download.pdf");
    document.querySelector("#view-result .again").textContent = t("action.back");
    $("check-structure").textContent = t("checks.moved");
    $("check-pages").textContent = t("checks.order");
    $("check-features").textContent = t({ organize: trimmed ? "checks.rest" : "checks.features", photos: "checks.photos" }[tool] ?? "checks.announced");
    $("check-visual").textContent = t("checks.sample", { count: number(sampled), total: number(total) });
    $("left-out").textContent = losses.length ? t("loss.done", { list: listOf(losses) }) : "";
  });
  show("result", $("result-title"));
}

let cardUrl = null;
function closeShare() {
  if ($("share").open) $("share").close();
  if (cardUrl) URL.revokeObjectURL(cardUrl);
  cardUrl = null;
}

async function openShare() {
  const mine = current;
  const { sizes } = mine;
  const blob = await shareCard(sizes);
  if (current !== mine || !mine.url) return;
  closeShare();
  cardUrl = URL.createObjectURL(blob);
  const card = { files: [new File([blob], "pagefang.png", { type: "image/png" })], text: shareText(sizes) };
  $("share-image").src = $("share-save").href = cardUrl;
  $("share-image").alt = card.text;
  $("share-post").href = postUrl(sizes);
  $("share-send").hidden = !navigator.canShare?.(card);
  // Rejects when the person closes the system's share sheet, which needs no message.
  $("share-send").onclick = () => navigator.share(card).catch(() => {});
  $("share").showModal();
}

function offer(blob, name) {
  current.result = { blob, name };
  current.url = URL.createObjectURL(blob);
  $("download").href = current.url;
  $("download").download = name;
}

/** Runs one strength. `label` is its text key when several are tried. */
async function shrinkOnce(file, strength, label, allowSigned, signal) {
  let state = { done: 0, total: 0, imageBytesBefore: 0, imageBytesAfter: 0 };
  say(() => {
    const writing = state.total > 0 && state.done === state.total;
    const step = { done: number(state.done), total: number(state.total), strength: label && t(label) };
    $("work-title").textContent = state.total === 0
      ? t("file.reading")
      : writing ? t("work.writing") : t(label ? "work.trying" : "work.shrinking", step);
    const saved = state.imageBytesBefore - state.imageBytesAfter;
    $("work-saved").textContent = saved > 0 ? t("work.saved", { size: size(saved) }) : "";
  });
  $("progress").value = 0;
  const result = await runJob({ type: "shrink", file, strength, allowSigned }, {
    signal,
    onProgress: (next) => {
      const saved = next.imageBytesBefore - next.imageBytesAfter;
      if (saved > state.imageBytesBefore - state.imageBytesAfter) letDropFall();
      setThickness(1 - saved / file.size);
      state = next;
      $("progress").value = state.total ? state.done / state.total : 1;
      redraw();
    },
  });
  return { ...result, strength, label, blob: result.bytes && new Blob([result.bytes], { type: "application/pdf" }) };
}

/** With a `limit` in bytes, `strength` is ignored and the gentlest one that fits is used. */
async function startShrink(mine, allowSigned, strength, limit) {
  const [{ file }] = mine.items;
  const before = original(mine.items[0]).size;
  const abort = (mine.abort = new AbortController());
  announce("");
  show("work", $("work-title"));
  try {
    const made = [];
    for (const [name, level] of limit ? GENTLEST_FIRST : [[null, strength]]) {
      const attempt = await shrinkOnce(file, level, name && `strength.${name}`, allowSigned, abort.signal);
      if (attempt.blob?.size < before) made.push({ ...attempt, bytes: null });
      if (attempt.blob?.size <= limit) break;
    }
    if (made.length === 0) return showLean(limit);
    say(() => { $("work-title").textContent = t("work.checking"); });
    $("progress").removeAttribute("value");
    // The smallest one first. When it changed the pages too much, a gentler one is the best we can offer.
    made.sort((a, b) => a.blob.size - b.blob.size);
    for (const [i, attempt] of made.entries()) {
      let pages;
      try {
        pages = await check(mine, attempt.blob, attempt, attempt.strength, abort.signal);
      } catch (error) {
        if (error instanceof CheckError && error.key === "error.visual" && i + 1 < made.length) continue;
        throw error;
      }
      if (current !== mine || abort.signal.aborted) return;
      return await showResult(attempt, pages, limit);
    }
  } catch (error) {
    stopped(mine, abort, error);
  }
}

/** The last gate before a download: draws sampled pages of both files and compares them. */
async function check(mine, blob, { report, tally }, strength, signal) {
  mine.before?.destroy();
  mine.after?.destroy();
  mine.before = mine.after = null;
  try {
    mine.before = await openPreview(original(mine.items[0]));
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

function showLean(limit) {
  $("evidence").hidden = $("download").hidden = $("share-open").hidden = $("shrink-next").hidden = true;
  $("result-limit").hidden = !limit;
  $("result-images").textContent = "";
  say(() => {
    document.querySelector("#view-result .again").textContent = t("action.again");
    $("result-title").textContent = t("result.lean");
    $("result-body").textContent = t("result.lean.body");
    $("result-limit").textContent = limit ? t("result.lean.limit", { limit: size(limit) }) : "";
  });
  show("result", $("result-title"));
}

async function showResult({ blob, report, tally, label }, pages, limit) {
  const file = original(current.items[0]);
  const losses = lossKeys();
  setThickness(blob.size / file.size);
  offer(blob, outputName(file.name, "pagefang"));
  current.sizes = { before: file.size, after: blob.size };
  $("evidence").hidden = $("download").hidden = $("comparison").hidden = $("share-open").hidden = false;
  $("shrink-next").hidden = true;
  $("left-out").hidden = losses.length === 0;
  const fits = blob.size <= limit;
  $("result-limit").hidden = !limit || fits;
  $("compare-page").replaceChildren(...pages.map((page) => new Option(String(page), String(page))));
  if (tally.mostChangedPage) $("compare-page").value = String(tally.mostChangedPage);
  say(() => {
    const percent = number(1 - blob.size / file.size, { style: "percent", maximumFractionDigits: 0 });
    const now = document.createElement("span");
    now.className = "now";
    now.textContent = `→ ${size(blob.size)}`;
    $("result-title").replaceChildren(`${size(file.size)} `, now);
    const facts = limit ? { percent, limit: size(limit), strength: t(label) } : { percent };
    $("result-body").textContent = t(fits ? "result.fits" : "result.percent", facts);
    $("result-limit").textContent = limit && !fits ? t("result.tooBig", facts) : "";
    $("result-images").textContent = tally.images
      ? t("result.images", { changed: number(tally.imagesChanged), total: number(tally.images) })
      : "";
    $("download").textContent = t("action.download");
    document.querySelector("#view-result .again").textContent = t("action.again");
    $("check-structure").textContent = t("checks.structure");
    $("check-pages").textContent = t("checks.pages");
    $("check-features").textContent = t("checks.features");
    $("check-visual").textContent = pages.length === report.pages
      ? t("checks.visual.all")
      : t("checks.visual", { pages: pages.map((page) => number(page)).join(", ") });
    $("left-out").textContent = losses.length ? t("loss.done", { list: listOf(losses) }) : "";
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

/** Files dropped while merging join the list; anywhere else they replace what is open. */
function pick(files) {
  if (files.length === 0) return;
  if (["merge", "photos"].includes(current?.tool) && document.body.dataset.view === "options") add([...files]);
  else open([...files]);
}

const mergeList = new MergeList({ list: $("merge-list"), say: announce, onChange: describeOptions });
const organizer = new Organizer({
  grid: $("page-grid"),
  buttons: {
    turn: $("page-turn"), delete: $("page-delete"), earlier: $("page-earlier"),
    later: $("page-later"), undo: $("page-undo"), redo: $("page-redo"),
  },
  say: announce,
  onChange: describeOptions,
});

for (const id of ["file", "more", "more-photos"]) {
  $(id).addEventListener("change", (event) => {
    const files = [...event.target.files];
    // Lets the same file be chosen again.
    event.target.value = "";
    pick(files);
  });
}
for (const input of document.querySelectorAll("input[name=tool]")) {
  input.addEventListener("change", () => {
    $("add-problem").textContent = "";
    chooseTool(input.value);
    describeOptions();
  });
}
for (const input of document.querySelectorAll("input[name=strength]")) {
  input.addEventListener("change", () => { $("shrink-fit").hidden = input.value !== "fit"; });
}
for (const input of document.querySelectorAll("input[name=split]")) input.addEventListener("change", showSplitDetail);
$("start").addEventListener("click", start);
$("cancel").addEventListener("click", () => current?.abort?.abort());
for (const button of document.querySelectorAll(".again")) {
  button.addEventListener("click", () => {
    releaseResult();
    showOptions();
  });
}
$("shrink-next").addEventListener("click", () => {
  const { blob, name } = current.result;
  open([new File([blob], name, { type: "application/pdf" })], "shrink");
});
$("share-open").addEventListener("click", openShare);
// Rejects when the person closes the system's share sheet, which needs no message.
$("send").addEventListener("click", () => navigator.share(current.shared).catch(() => {}));
for (const button of document.querySelectorAll(".feedback-open")) {
  button.addEventListener("click", () => {
    const { version, tool } = document.documentElement.dataset;
    const details = feedbackDetails({ version, language: currentLanguage(), tool: current?.tool ?? tool, code: failure });
    $("feedback-details").textContent = details;
    for (const template of ["problem", "idea"]) $(`feedback-${template}`).href = issueUrl(template, details);
    $("feedback").showModal();
  });
}
$("changelog-open").addEventListener("click", () => $("changelog").showModal());
$("changelog").addEventListener("click", (event) => {
  // The dialog has no padding, so only a click outside it lands on the dialog itself.
  if (event.target === $("changelog")) $("changelog").close();
});
$("slider").addEventListener("input", moveSlider);
$("compare-page").addEventListener("change", drawComparison);
for (const button of document.querySelectorAll(".other-file")) button.addEventListener("click", reset);
async function switchLanguage(next, options) {
  await useLanguage(next, options);
  for (const text of document.querySelectorAll("[data-changelog]")) text.hidden = text.lang !== next;
  for (const button of document.querySelectorAll("[data-language]")) {
    button.setAttribute("aria-pressed", String(button.dataset.language === next));
  }
  relabel();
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
  if (!$("signed").open && !$("locked").open) pick(event.dataTransfer.files);
});

await switchLanguage(preferredLanguage());
document.querySelector(`input[name=strength][value="${Strength.BITE}"]`).checked = true;
document.documentElement.dataset.ready = "true";

const showConnection = () => { $("offline").hidden = navigator.onLine; };
addEventListener("online", showConnection);
addEventListener("offline", showConnection);
showConnection();
// Private windows can refuse this. The page then simply needs a network.
navigator.serviceWorker?.register(new URL("sw.js", ROOT)).catch(() => {});
