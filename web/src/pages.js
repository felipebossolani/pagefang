// Page choices as plain data: ranges, the organized list, output names and what will not go along.
import { Feature } from "./engine.js";

/** More pages than this in one job is a typing mistake, not a document. */
const MAX_PICKS = 20_000;

const span = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** "1-3, 5" becomes [[0, 1, 2], [4]]. Returns null when it is not valid for `total` pages. */
export function parseRanges(text, total) {
  const ranges = [];
  let count = 0;
  for (const part of text.split(/[,;]/).map((piece) => piece.trim()).filter(Boolean)) {
    const match = /^(\d{1,7})(?:\s*[-–—]\s*(\d{1,7}))?$/.exec(part);
    if (!match) return null;
    const from = Number(match[1]);
    const to = Number(match[2] ?? match[1]);
    if (from < 1 || to < from || to > total) return null;
    count += to - from + 1;
    if (count > MAX_PICKS) return null;
    ranges.push(span(from - 1, to - 1));
  }
  return ranges;
}

/** Groups of `size` pages; the last one can be shorter. */
export function everyPages(total, size) {
  if (!Number.isInteger(size) || size < 1) return null;
  return Array.from({ length: Math.ceil(total / size) }, (_, i) => span(i * size, Math.min(total, (i + 1) * size) - 1));
}

/** "4,5" and "MB" become 4500000. Null when it is not a size. Megabytes are counted the strict way. */
export function parseLimit(text, unit) {
  if (!/^\d{1,6}([.,]\d{1,3})?$/.test(text.trim())) return null;
  return Math.round(Number(text.trim().replace(",", ".")) * { KB: 1e3, MB: 1e6 }[unit]) || null;
}

/**
 * Cuts a document into parts of at most `limit` bytes, each with as many pages as fit.
 * `build(pages)` returns the real file for a list of pages: pages share fonts and images, so their
 * sizes do not simply add up. Returns { parts: [{ pages, bytes, report }] }, or { tooBig: { page, size } }
 * when one page alone is over the limit.
 */
export function fitParts(total, limit, fileSize, build) {
  const parts = [];
  let guess = Math.max(1, Math.floor((total * limit) / fileSize));
  for (let at = 0; at < total; at += guess) {
    let best = null;
    let fits = 0;
    let fails = total - at + 1;
    let count = Math.min(guess, total - at);
    let size = 0;
    while (fits + 1 < fails) {
      const pages = span(at, at + count - 1);
      const made = build(pages);
      size = made.bytes.byteLength;
      if (size <= limit) {
        fits = count;
        best = { pages, ...made };
      } else {
        fails = count;
      }
      // Grows fast until something fails, then closes in.
      count = fails > total - at ? Math.min(fits * 2, total - at) : (fits + fails) >> 1;
    }
    if (!best) return { tooBig: { page: at, size } };
    parts.push(best);
    guess = fits;
  }
  return { parts };
}

const stem = (name) => name.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_") || "document";

/** One output per group, named after the pages it holds. Repeated names get a number. */
export function splitOutputs(fileName, groups) {
  const digits = String(Math.max(...groups.flat()) + 1).length;
  const label = (page) => String(page + 1).padStart(digits, "0");
  const used = new Map();
  return groups.map((pages) => {
    const contiguous = pages.every((page, i) => i === 0 || page === pages[i - 1] + 1);
    const which = pages.length === 1 ? label(pages[0]) : contiguous ? `${label(pages[0])}-${label(pages.at(-1))}` : "selection";
    const base = `${stem(fileName)}-${which}`;
    const seen = (used.get(base) ?? 0) + 1;
    used.set(base, seen);
    return { name: seen === 1 ? `${base}.pdf` : `${base} (${seen}).pdf`, picks: pages.map((page) => ({ page })) };
  });
}

/** One image for each page, in the order given: "report-07.jpg". */
export const imageOutputs = (fileName, pages, extension) =>
  splitOutputs(fileName, pages.map((page) => [page])).map(({ name }, i) => ({ name: name.replace(/pdf$/, extension), page: pages[i] }));

/** "IMG 1.jpg" becomes "IMG 1.pdf". */
export const photoName = (fileName, suffix = "") => `${stem(fileName.replace(/\.(jpe?g|png)$/i, ""))}${suffix}.pdf`;

export const outputName = (fileName, suffix, extension = "pdf") => `${stem(fileName)}-${suffix}.${extension}`;

/** The page order being edited, with undo and redo. */
export class PageList {
  constructor(total) {
    this.items = Array.from({ length: total }, (_, page) => ({ page, turn: 0 }));
    this.total = total;
    this.past = [];
    this.future = [];
  }

  #change(items) {
    this.past.push(this.items);
    this.future = [];
    this.items = items;
  }

  turn(chosen) {
    this.#change(this.items.map((item) => (chosen.has(item.page) ? { ...item, turn: (item.turn + 90) % 360 } : item)));
  }

  /** New pages go to the end. Earlier steps do not know them, so they can no longer be undone. */
  extend(total) {
    for (let page = this.total; page < total; page++) this.items = [...this.items, { page, turn: 0 }];
    this.total = total;
    this.past = [];
    this.future = [];
  }

  /** The last page cannot be deleted: a PDF needs one. */
  remove(chosen) {
    const left = this.items.filter(({ page }) => !chosen.has(page));
    if (left.length === 0 || left.length === this.items.length) return false;
    this.#change(left);
    return true;
  }

  move(from, to) {
    if (from === to || to < 0 || to >= this.items.length) return false;
    const items = [...this.items];
    items.splice(to, 0, ...items.splice(from, 1));
    this.#change(items);
    return true;
  }

  /** Moves the chosen pages one place, keeping their order. */
  shift(chosen, step) {
    const items = [...this.items];
    const order = step < 0 ? items.keys() : [...items.keys()].reverse();
    let moved = false;
    for (const i of order) {
      const next = items[i + step];
      if (!chosen.has(items[i].page) || !next || chosen.has(next.page)) continue;
      [items[i], items[i + step]] = [next, items[i]];
      moved = true;
    }
    if (moved) this.#change(items);
    return moved;
  }

  undo() {
    if (this.past.length === 0) return;
    this.future.push(this.items);
    this.items = this.past.pop();
  }

  redo() {
    if (this.future.length === 0) return;
    this.past.push(this.items);
    this.items = this.future.pop();
  }

  get trimmed() {
    return this.items.length < this.total;
  }

  get changed() {
    return this.trimmed || this.items.some(({ page, turn }, i) => page !== i || turn !== 0);
  }
}

const LOSSES = [
  [Feature.FORMS | Feature.XFA | Feature.SIGNATURE_FIELD, "loss.forms"],
  [Feature.OUTLINES, "loss.outlines"],
  [Feature.ATTACHMENTS, "loss.attachments"],
  [Feature.DESTS, "loss.links"],
  [Feature.TAGS, "loss.tags"],
  [Feature.PAGE_LABELS, "loss.labels"],
  [Feature.JAVASCRIPT, "loss.scripts"],
];

/** Text keys for what the output cannot keep. Shown before the work starts and again in the result. */
export function lossesOf(tool, flags, trimmed) {
  if (tool === "organize") return trimmed && flags & Feature.TAGS ? ["loss.tags"] : [];
  if (tool === "shrink" || tool === "photos") return [];
  if (tool === "images") return ["loss.text"];
  const keys = LOSSES.filter(([mask]) => flags & mask && (trimmed || mask !== Feature.OUTLINES)).map(([, key]) => key);
  if (tool === "merge" && flags & Feature.OUTPUT_INTENT) keys.push("loss.color");
  if (flags & Feature.METADATA) keys.push("loss.details");
  if (tool === "merge") keys.push("loss.titles");
  return keys;
}

/** True when everything missing from the output was announced. The last guard against a silent loss. */
export function lossWasAnnounced(tool, before, after, trimmed) {
  const missing = before & ~after;
  const fromDeletedPages = Feature.FORMS | Feature.XFA | Feature.SIGNATURE | Feature.SIGNATURE_FIELD | Feature.JAVASCRIPT | Feature.ATTACHMENTS;
  const allowed = {
    organize: trimmed ? Feature.TAGS | fromDeletedPages : 0,
    split: ~(Feature.LAYERS | Feature.OUTPUT_INTENT),
    merge: ~(Feature.LAYERS | (trimmed ? 0 : Feature.OUTLINES)),
    photos: 0,
  }[tool];
  return (missing & ~allowed) === 0;
}
