// Stage 1 contract: rewriting a whole document loses nothing.
// The engine checks itself; qpdf and Poppler check it from the outside.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Engine, EngineError, Status } from "../web/src/engine.js";
import { makeFixtures } from "./lib/fixtures.mjs";
import { extractText, qpdfCheck, renderPages, run, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const module = await WebAssembly.compile(await readFile(wasmPath));
const fixtures = await makeFixtures();
const TIME_LIMIT_MS = 10_000;

/** Structure as qpdf sees it, with object numbers replaced by first-visit order. */
async function structure(file) {
  const { stdout } = await run("qpdf", ["--json=2", "--json-key=qpdf", "--json-stream-data=inline", "--decode-level=none", file]);
  // qpdf 11 prints the PDF real "4." as is, which is not valid JSON.
  const json = stdout.toString().replace(/^(\s*(?:"[^"]*": )?-?\d+)\.(,?)$/gm, "$1.0$2");
  const objects = JSON.parse(json).qpdf[1];
  const order = new Map();
  const out = [];
  const queue = [];
  const canonical = (value) => {
    if (typeof value === "string" && /^\d+ \d+ R$/.test(value)) {
      const target = objects[`obj:${value}`];
      if (!target || target.value === null) return null;
      if (!order.has(value)) {
        order.set(value, order.size);
        queue.push(target);
      }
      return `ref ${order.get(value)}`;
    }
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object") {
      return Object.keys(value).sort().filter((key) => key !== "/Length").map((key) => [key, canonical(value[key])]).filter(([, v]) => v !== null);
    }
    return value;
  };
  const trailer = objects.trailer.value;
  out.push(canonical({ "/Root": trailer["/Root"], "/Info": trailer["/Info"] ?? null, "/ID": trailer["/ID"]?.[0] ?? null }));
  for (let item = queue.shift(); item; item = queue.shift()) {
    out.push(item.stream ? [canonical(item.stream.dict), item.stream.data] : canonical(item.value));
  }
  return out;
}

test("Should_ImportNothing_When_ModuleIsBuilt", () => {
  assert.deepEqual(WebAssembly.Module.imports(module), []);
});

test("round trip", { concurrency: 8 }, async (t) => {
  await Promise.all(
    fixtures.map((fixture) =>
      t.test(fixture.name, async () => {
        const engine = await Engine.load(module);
        const before = Buffer.from(fixture.bytes);
        const started = performance.now();
        let result;
        let status = Status.OK;
        try {
          result = engine.roundTrip(fixture.bytes);
        } catch (error) {
          if (!(error instanceof EngineError)) throw error;
          status = error.status;
        }
        assert.ok(performance.now() - started < TIME_LIMIT_MS, "took too long");
        assert.equal(status, fixture.status, "status");
        assert.ok(before.equals(fixture.bytes), "the original bytes changed");
        if (status !== Status.OK) return;

        assert.equal(result.report.pages, fixture.pages, "page count");
        assert.equal(result.report.flags, fixture.flags, "features");
        await withTempDir(async (dir) => {
          const [source, target] = await Promise.all([
            writeTemp(dir, "before.pdf", fixture.bytes),
            writeTemp(dir, "after.pdf", result.bytes),
          ]);
          const [complaints, textBefore, textAfter, treeBefore, treeAfter] = await Promise.all([
            qpdfCheck(target), extractText(source), extractText(target), structure(source), structure(target),
          ]);
          assert.equal(complaints, "", "qpdf --check");
          assert.equal(textAfter, textBefore, "extracted text");
          assert.deepEqual(treeAfter, treeBefore, "object structure");
          const [pagesBefore, pagesAfter] = await Promise.all([renderPages(source, dir), renderPages(target, dir)]);
          assert.ok(pagesBefore.length > 0, "nothing was rendered");
          assert.equal(pagesAfter.length, pagesBefore.length, "rendered pages");
          pagesBefore.forEach((page, i) => assert.ok(page.equals(pagesAfter[i]), `pixels differ on page ${i + 1}`));
        });
      }),
    ),
  );
});
