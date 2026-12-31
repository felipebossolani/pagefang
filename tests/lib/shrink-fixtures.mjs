// Runs every good fixture at one strength. One test file per strength keeps them in separate processes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Engine, Status, Strength } from "../../web/src/engine.js";
import { makeFixtures } from "./fixtures.mjs";
import { extractText, qpdfCheck, renderPages, wasmPath, withTempDir, writeTemp } from "./tools.mjs";

// Largest mean difference per channel (0 to 255) allowed at 50 dpi for the lossy strengths.
const TOLERANCE = { [Strength.NIBBLE]: 0, [Strength.BITE]: 3, [Strength.DRAIN]: 4 };

function meanDifference(a, b) {
  if (a.length !== b.length) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

export async function checkStrength(name) {
  const strength = Strength[name];
  const module = await WebAssembly.compile(await readFile(wasmPath));
  const fixtures = (await makeFixtures()).filter(({ status }) => status === Status.OK);
  test(`every fixture at ${name}`, { concurrency: 8 }, async (t) => {
    await Promise.all(fixtures.map((fixture) =>
      t.test(fixture.name, async () => {
        const engine = await Engine.load(module);
        const { bytes, report } = engine.shrink(fixture.bytes, strength, { allowSigned: true });
        assert.equal(report.pages, fixture.pages);
        if (bytes === null) return;
        assert.ok(bytes.length < fixture.bytes.length, "output is not smaller");
        await withTempDir(async (dir) => {
          const source = await writeTemp(dir, "before.pdf", fixture.bytes);
          const target = await writeTemp(dir, "after.pdf", bytes);
          const [complaints, textBefore, textAfter, before, after] = await Promise.all([
            qpdfCheck(target), extractText(source), extractText(target), renderPages(source, dir), renderPages(target, dir),
          ]);
          assert.equal(complaints, "", "qpdf --check");
          assert.equal(textAfter, textBefore, "extracted text");
          assert.equal(after.length, before.length, "rendered pages");
          before.forEach((page, i) => {
            const difference = meanDifference(page, after[i]);
            assert.ok(difference <= TOLERANCE[strength], `page ${i + 1} differs by ${difference.toFixed(2)}`);
          });
        });
      }),
    ));
  });
}
