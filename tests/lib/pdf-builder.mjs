// Minimal PDF writer for test fixtures. It shares no code with the engine on purpose.
import { deflateSync } from "node:zlib";

export const latin1 = (text) => Buffer.from(text, "latin1");

export class PdfBuilder {
  constructor(version = "1.7") {
    this.version = version;
    this.objects = [null];
  }

  /** Reserves an object number to be filled later with set(). */
  reserve() {
    this.objects.push(null);
    return this.objects.length - 1;
  }

  set(num, body) {
    this.objects[num] = Buffer.isBuffer(body) ? body : latin1(body);
    return num;
  }

  add(body) {
    return this.set(this.reserve(), body);
  }

  streamBody(dict, bytes, { deflate = false } = {}) {
    const raw = Buffer.isBuffer(bytes) ? bytes : latin1(bytes);
    const payload = deflate ? deflateSync(raw, { level: 1 }) : raw;
    const filter = deflate ? "/Filter /FlateDecode " : "";
    return Buffer.concat([
      latin1(`<< ${dict} ${filter}/Length ${payload.length} >>\nstream\n`),
      payload,
      latin1("\nendstream"),
    ]);
  }

  stream(dict, bytes, options) {
    return this.add(this.streamBody(dict, bytes, options));
  }

  /** Classic single-section file. `trailer` is extra text for the trailer dictionary. */
  build(root, trailer = "") {
    const parts = [latin1(`%PDF-${this.version}\n%\xe2\xe3\xcf\xd3\n`)];
    let at = parts[0].length;
    const offsets = [0];
    for (let num = 1; num < this.objects.length; num++) {
      const chunk = Buffer.concat([latin1(`${num} 0 obj\n`), this.objects[num] ?? latin1("null"), latin1("\nendobj\n")]);
      offsets.push(at);
      parts.push(chunk);
      at += chunk.length;
    }
    const rows = offsets.map((offset, num) =>
      num === 0 ? "0000000000 65535 f \n" : `${String(offset).padStart(10, "0")} 00000 n \n`,
    );
    parts.push(
      latin1(
        `xref\n0 ${offsets.length}\n${rows.join("")}trailer\n<< /Size ${offsets.length} /Root ${root} 0 R ${trailer} >>\n` +
          `startxref\n${at}\n%%EOF\n`,
      ),
    );
    return Buffer.concat(parts);
  }
}

/** Appends an incremental update that replaces or adds the given objects. */
export function appendUpdate(base, root, changes) {
  const text = base.toString("latin1");
  const prev = Number(text.slice(text.lastIndexOf("startxref") + 9).trim().split(/\s/)[0]);
  const size = Number(/\/Size (\d+)/.exec(text.slice(text.lastIndexOf("trailer")))[1]);
  const parts = [base];
  let at = base.length;
  let xref = "xref\n";
  let top = size;
  for (const [num, body] of changes) {
    const chunk = Buffer.concat([latin1(`${num} 0 obj\n`), Buffer.isBuffer(body) ? body : latin1(body), latin1("\nendobj\n")]);
    xref += `${num} 1\n${String(at).padStart(10, "0")} 00000 n \n`;
    parts.push(chunk);
    at += chunk.length;
    top = Math.max(top, num + 1);
  }
  parts.push(latin1(`${xref}trailer\n<< /Size ${top} /Root ${root} 0 R /Prev ${prev} >>\nstartxref\n${at}\n%%EOF\n`));
  return Buffer.concat(parts);
}

/** Deterministic pseudo-random numbers, so fixtures are the same on every run. */
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Photo-like pixels: smooth gradients, soft shapes and a little grain. */
export function photo(width, height, channels, seed = 1) {
  const random = prng(seed);
  const out = Buffer.alloc(width * height * channels);
  const phase = Array.from({ length: channels }, () => random() * 6);
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const grain = (random() - 0.5) * 14;
      for (let c = 0; c < channels; c++) {
        const wave = Math.sin((x / width) * 5 + phase[c]) + Math.cos((y / height) * 4 + phase[c] * 2);
        out[at++] = Math.max(0, Math.min(255, 128 + wave * 55 + grain));
      }
    }
  }
  return out;
}
