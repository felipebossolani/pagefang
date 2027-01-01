// Runs one engine job and is then thrown away, so a crash or a cancel frees everything.
import { Engine, EngineError, isPhoto } from "./engine.js";
import { fitParts } from "./pages.js";
import { crc32 } from "./zip.js";

// Posting every tiny step would only slow the job down.
const PROGRESS_INTERVAL_MS = 50;

self.onmessage = async ({ data: { type, file, files, strength, allowSigned, outputs, keep, limit } }) => {
  try {
    const [module, ...buffers] = await Promise.all([
      WebAssembly.compileStreaming(fetch(new URL("../pagefang.wasm", import.meta.url))),
      ...(files ?? [file]).map((one) => one.arrayBuffer()),
    ]);
    const engine = await Engine.load(module);
    const [input, ...others] = buffers.map((buffer) => new Uint8Array(buffer));
    if (type === "inspect") {
      // A photo becomes a PDF right away, so every tool can work with it.
      const made = isPhoto(input) ? engine.photo(input) : null;
      self.postMessage({ type: "done", result: { report: engine.inspect(made ?? input), made } }, made ? [made.buffer] : []);
      return;
    }
    if (type === "fit") {
      const result = engine.combine([input], ({ reports: [{ pages }], assemble }) => fitParts(pages, limit, input.byteLength, (chosen) => {
        self.postMessage({ type: "progress", state: { done: chosen[0], total: pages } });
        return assemble(chosen.map((page) => ({ page })));
      }), { allowSigned });
      if (result.parts?.length > 1) for (const part of result.parts) part.crc = crc32(part.bytes);
      self.postMessage({ type: "done", result }, result.parts?.map(({ bytes }) => bytes.buffer) ?? []);
      return;
    }
    if (type === "combine") {
      const built = engine.combine([input, ...others], ({ assemble }) => outputs.map(({ name, picks }, i) => {
        const { bytes, report } = assemble(picks, { keep });
        self.postMessage({ type: "progress", state: { done: i + 1, total: outputs.length } });
        return { name, bytes, report, crc: outputs.length > 1 ? crc32(bytes) : 0 };
      }), { allowSigned });
      self.postMessage({ type: "done", result: built }, built.map(({ bytes }) => bytes.buffer));
      return;
    }
    let last = 0;
    const result = engine.shrink(input, strength, {
      allowSigned,
      onProgress: (state) => {
        const now = performance.now();
        if (now - last < PROGRESS_INTERVAL_MS && state.done < state.total) return;
        last = now;
        self.postMessage({ type: "progress", state });
      },
    });
    self.postMessage({ type: "done", result }, result.bytes ? [result.bytes.buffer] : []);
  } catch (error) {
    // Anything that is not an engine status is a trap or a lack of memory.
    self.postMessage({ type: "failed", status: error instanceof EngineError ? error.status : null, source: error?.source });
  }
};
