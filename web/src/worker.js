// Runs one engine job and is then thrown away, so a crash or a cancel frees everything.
import { Engine, EngineError } from "./engine.js";

// Posting every tiny step would only slow the job down.
const PROGRESS_INTERVAL_MS = 50;

self.onmessage = async ({ data: { type, file, strength, allowSigned } }) => {
  try {
    const [module, buffer] = await Promise.all([
      WebAssembly.compileStreaming(fetch(new URL("../pdfang.wasm", import.meta.url))),
      file.arrayBuffer(),
    ]);
    const engine = await Engine.load(module);
    const input = new Uint8Array(buffer);
    if (type === "inspect") {
      self.postMessage({ type: "done", result: { report: engine.inspect(input) } });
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
    self.postMessage({ type: "failed", status: error instanceof EngineError ? error.status : null });
  }
};
