// Thin wrapper around the WebAssembly engine. Runs in a worker and in Node tests.

export const Status = Object.freeze({
  OK: 0,
  ENCRYPTED: 1,
  NOT_PDF: 2,
  DAMAGED: 3,
  LIMIT: 4,
  UNSUPPORTED: 5,
  VERIFY: 6,
  SESSION: 7,
  /** The result would not be smaller. Keep the original. */
  LEAN: 8,
  /** The file is signed and the caller did not confirm. Raised here, not by the engine. */
  SIGNED: 9,
  /** A photo that is damaged or of a kind the engine does not read. */
  PHOTO: 10,
});

export const Feature = Object.freeze({
  FORMS: 1,
  OUTLINES: 2,
  NAMES: 4,
  ATTACHMENTS: 8,
  DESTS: 16,
  TAGS: 32,
  LAYERS: 64,
  PAGE_LABELS: 128,
  METADATA: 256,
  SIGNATURE: 512,
  SIGNATURE_FIELD: 1024,
  PDFA: 2048,
  JAVASCRIPT: 4096,
  XFA: 8192,
  OUTPUT_INTENT: 16384,
});

export const Strength = Object.freeze({ NIBBLE: 0, BITE: 1, DRAIN: 2 });

const CHUNK = 1 << 20;

/** True for the first bytes of a JPEG or a PNG. */
export const isPhoto = (bytes) => [[0xff, 0xd8, 0xff], [0x89, 0x50, 0x4e, 0x47]].some((start) => start.every((byte, i) => bytes[i] === byte));

export class EngineError extends Error {
  constructor(status) {
    super(`engine status ${status}`);
    this.name = "EngineError";
    this.status = status;
  }
}

/** One engine instance. Discard it after any trap: its memory can no longer be trusted. */
export class Engine {
  static async load(module) {
    const compiled = module instanceof WebAssembly.Module ? module : await WebAssembly.compile(module);
    const instance = await WebAssembly.instantiate(compiled, {});
    instance.exports.__wasm_call_ctors?.();
    return new Engine(instance.exports);
  }

  constructor(exports) {
    this.x = exports;
    this.scratch = exports.blood_alloc(CHUNK, 16) >>> 0;
    if (this.scratch === 0) throw new EngineError(Status.LIMIT);
  }

  get memoryBytes() {
    return this.x.memory.buffer.byteLength;
  }

  /** Turns one JPEG or PNG into the bytes of a PDF with one page. */
  photo(input) {
    return this.#session(input, (handle) => {
      this.#check(this.x.pagefang_photo(handle));
      return this.#pull(handle);
    });
  }

  /** Writes a protected document that opens without a password as one without protection. */
  unlock(input) {
    return this.#session(input, (handle) => {
      this.#check(this.x.pagefang_unlock(handle));
      return this.#pull(handle);
    });
  }

  /** Reads the document without changing it. */
  inspect(input) {
    return this.#session(input, (handle) => this.#open(handle));
  }

  /**
   * Shrinks a document. `onProgress({ done, total, imageBytesBefore, imageBytesAfter })` runs after
   * every stream. Returns { bytes, report, tally }, or bytes === null when the file is already lean.
   */
  shrink(input, strength, { allowSigned = false, onProgress = () => {} } = {}) {
    return this.#session(input, (handle) => {
      const report = this.#open(handle);
      if (report.flags & Feature.SIGNATURE && !allowSigned) throw new EngineError(Status.SIGNED);
      this.#check(this.x.pagefang_shrink_start(handle, strength));
      for (let state = this.#progress(handle); state.done < state.total; ) {
        this.#check(this.x.pagefang_shrink_step(handle));
        state = this.#progress(handle);
        onProgress(state);
      }
      const status = this.x.pagefang_shrink_finish(handle);
      const tally = this.#tally(handle);
      if (status === Status.LEAN) return { bytes: null, report, tally };
      this.#check(status);
      return { bytes: this.#pull(handle), report, tally };
    });
  }

  /** Rewrites the whole document, verified by the engine. Returns { bytes, report }. */
  roundTrip(input) {
    return this.#session(input, (handle) => {
      this.#open(handle);
      this.#check(this.x.pagefang_round_trip(handle));
      return { bytes: this.#pull(handle), report: this.#report(handle) };
    });
  }

  /**
   * Opens several documents and calls `work({ reports, assemble })`.
   * `assemble(picks, { keep })` builds one verified file from `[{ source, page, turn }]`, with pages
   * counted from 0, and returns { bytes, report }. `keep` keeps everything around the pages.
   * An error raised by one document carries its index as `source`.
   */
  combine(inputs, work, { allowSigned = false } = {}) {
    const [first, ...others] = inputs;
    const reports = [];
    const open = (handle, source) => {
      try {
        const report = this.#open(handle);
        if (report.flags & Feature.SIGNATURE && !allowSigned) throw new EngineError(Status.SIGNED);
        reports.push(report);
      } catch (error) {
        throw Object.assign(error, { source });
      }
    };
    return this.#session(first, (handle) => {
      open(handle, 0);
      others.forEach((input, i) => this.#session(input, (other) => {
        open(other, i + 1);
        this.#check(this.x.pagefang_attach(handle, other));
      }));
      const assemble = (picks, { keep = false } = {}) => {
        for (const { source = 0, page, turn = 0 } of picks) this.#check(this.x.pagefang_pick(handle, source, page, turn));
        this.#check(this.x.pagefang_assemble(handle, keep ? 1 : 0));
        return { bytes: this.#pull(handle), report: { pages: this.#field(handle, 12), flags: this.#field(handle, 13) } };
      };
      return work({ reports, assemble });
    });
  }

  #session(input, work) {
    const handle = this.x.pagefang_new(input.byteLength);
    if (handle === 0n) throw new EngineError(Status.LIMIT);
    try {
      for (let at = 0; at < input.byteLength; at += CHUNK) {
        const part = input.subarray(at, at + CHUNK);
        // Memory growth detaches the old buffer, so the view is rebuilt every time.
        new Uint8Array(this.x.memory.buffer, this.scratch, part.byteLength).set(part);
        this.#check(this.x.pagefang_push(handle, this.scratch, part.byteLength));
      }
      return work(handle);
    } finally {
      try {
        this.x.pagefang_drop(handle);
      } catch {
        // After a trap every export refuses to run; the caller discards the instance.
      }
    }
  }

  #open(handle) {
    this.#check(this.x.pagefang_open(handle));
    return this.#report(handle);
  }

  #field(handle, n) {
    return this.x.pagefang_report(handle, n) >>> 0;
  }

  #progress(handle) {
    const field = (n) => this.#field(handle, n);
    return { done: field(4), total: field(5), imageBytesBefore: field(8), imageBytesAfter: field(9) };
  }

  #tally(handle) {
    const field = (n) => this.#field(handle, n);
    return { images: field(6), imagesChanged: field(7), imageBytesBefore: field(8), imageBytesAfter: field(9), merged: field(10), mostChangedPage: field(11) };
  }

  #check(status) {
    if (status !== Status.OK) throw new EngineError(status);
  }

  #report(handle) {
    const field = (n) => this.#field(handle, n);
    return { pages: field(0), objects: field(1), streams: field(2), flags: field(3) };
  }

  #pull(handle) {
    const out = new Uint8Array(this.x.pagefang_output_len(handle) >>> 0);
    for (let at = 0; at < out.byteLength; ) {
      const n = this.x.pagefang_pull(handle, at, this.scratch, Math.min(CHUNK, out.byteLength - at)) >>> 0;
      if (n === 0) throw new EngineError(Status.SESSION);
      out.set(new Uint8Array(this.x.memory.buffer, this.scratch, n), at);
      at += n;
    }
    return out;
  }
}
