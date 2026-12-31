// One worker per job. The page survives whatever happens inside it.

/** Longest silence allowed. One very large image can take several seconds on a phone. */
const SILENCE_LIMIT_MS = 120_000;

export class JobError extends Error {
  /** `reason` is "engine", "crash", "timeout" or "cancelled". */
  constructor(reason, status = null, source = undefined) {
    super(reason);
    this.name = "JobError";
    this.reason = reason;
    this.status = status;
    /** Index of the file that caused it, when only one did. */
    this.source = source;
  }
}

export function runJob(request, { signal, onProgress = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    let timer;
    const finish = (settle, value) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      worker.terminate();
      settle(value);
    };
    const cancel = () => finish(reject, new JobError("cancelled"));
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(reject, new JobError("timeout")), SILENCE_LIMIT_MS);
    };
    worker.onmessage = ({ data }) => {
      watch();
      if (data.type === "progress") onProgress(data.state);
      else if (data.type === "done") finish(resolve, data.result);
      else finish(reject, data.status === null ? new JobError("crash") : new JobError("engine", data.status, data.source));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish(reject, new JobError("crash"));
    };
    if (signal?.aborted) return cancel();
    signal?.addEventListener("abort", cancel);
    watch();
    worker.postMessage(request);
  });
}
