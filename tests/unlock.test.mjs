// Protected files that open without a password: the same document comes out, without the protection.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Engine, EngineError, Status } from "../web/src/engine.js";
import { makeFixtures } from "./lib/fixtures.mjs";
import { pool, qpdfCheck, run, wasmPath, withTempDir, writeTemp } from "./lib/tools.mjs";

const module = await WebAssembly.compile(await readFile(wasmPath));
const fixtures = (await makeFixtures()).filter(({ status }) => status === Status.OK);
const unlock = async (bytes) => (await Engine.load(module)).unlock(bytes);

const KINDS = {
  "rc4-40": ["--allow-weak-crypto", "--encrypt", "", "owner", "40", "--"],
  "rc4-128": ["--allow-weak-crypto", "--encrypt", "", "owner", "128", "--use-aes=n", "--"],
  "aes-128": ["--allow-weak-crypto", "--encrypt", "", "owner", "128", "--use-aes=y", "--"],
  "aes-128-open-metadata": ["--allow-weak-crypto", "--encrypt", "", "owner", "128", "--use-aes=y", "--cleartext-metadata", "--"],
  "aes-256-r5": ["--allow-weak-crypto", "--encrypt", "", "owner", "256", "--force-R5", "--"],
  "aes-256": ["--encrypt", "", "owner", "256", "--print=none", "--modify=none", "--"],
  "aes-256-open-metadata": ["--encrypt", "", "owner", "256", "--cleartext-metadata", "--"],
};

/** Every object by the path that leads to it, with exact strings and stream data. */
async function contents(dir, file) {
  // qpdf copies numbers such as "4." as they are, which is not JSON.
  const { stdout } = await run("qpdf", ["--json=2", "--json-stream-data=inline", "--decode-level=none", file, "-"], { maxBuffer: 1 << 30 });
  const objects = JSON.parse(stdout.toString().replace(/(\d)\.(?=[\s,])/g, "$1")).qpdf[1];
  const numbers = new Map();
  const order = [];
  const walk = (value, key) => {
    if (typeof value === "string" && /^\d+ \d+ R$/.test(value)) {
      const target = objects[`obj:${value}`];
      if (!target) return null;
      if (!numbers.has(value)) { numbers.set(value, numbers.size); order.push(value); }
      return `ref ${numbers.get(value)}`;
    }
    if (Array.isArray(value)) return value.map((item) => walk(item));
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.keys(value).filter((name) => name !== "/Length" && !(key === "root" && ["/Extensions", "/Version"].includes(name))).sort().map((name) => [name, walk(value[name])]));
    }
    return value;
  };
  const { "/Root": root, "/Info": info } = objects.trailer.value;
  walk([root, info ?? null]);
  const found = [];
  for (let i = 0; i < order.length; i++) {
    const object = objects[`obj:${order[i]}`];
    found.push(object.stream ? [walk(object.stream.dict), object.stream.data] : walk(object.value, i === 0 ? "root" : ""));
  }
  return found;
}

for (const [kind, options] of Object.entries(KINDS)) {
  test(`Should_KeepEverything_When_ProtectionIs_${kind}`, async () => {
    const cases = fixtures.filter((fixture) => fixture.bytes.length < 3e6).flatMap((fixture) => ["disable", "generate"].map((layout) => ({ ...fixture, layout })))
      // qpdf itself cannot write this one with object streams.
      .filter(({ name, layout }) => name !== "odd-tokens" || layout === "disable");
    await pool(cases, 4, async ({ name, bytes, layout }) => {
      await withTempDir(async (dir) => {
        const plain = await writeTemp(dir, "plain.pdf", bytes);
        // Both go through qpdf, so that only the protection differs.
        const same = [`--object-streams=${layout}`, "--stream-data=preserve", "--warning-exit-0"];
        await run("qpdf", [...same, plain, `${dir}/open.pdf`]);
        await run("qpdf", [...same, plain, ...options, `${dir}/locked.pdf`]);
        const out = await unlock(await readFile(`${dir}/locked.pdf`)).catch((error) => assert.fail(`${name} ${layout}: ${error}`));
        const file = await writeTemp(dir, "out.pdf", out);
        assert.equal(await qpdfCheck(file), "", `${name} ${layout}`);
        assert.ok(!Buffer.from(out).includes("/Encrypt"), name);
        assert.deepEqual(await contents(dir, file), await contents(dir, `${dir}/open.pdf`), `${name} ${layout}`);
      });
    });
  });
}

test("Should_AskForThePassword_When_OneIsNeeded", async () => {
  const [{ bytes }] = fixtures;
  for (const [kind, options] of Object.entries(KINDS)) {
    await withTempDir(async (dir) => {
      const needed = options.map((option) => (option === "" ? "secret" : option));
      await run("qpdf", [await writeTemp(dir, "plain.pdf", bytes), ...needed, `${dir}/locked.pdf`]);
      await assert.rejects(unlock(await readFile(`${dir}/locked.pdf`)), (error) => error instanceof EngineError && error.status === Status.ENCRYPTED, kind);
    });
  }
});

test("Should_Refuse_When_ProtectedDataWasChanged", async () => {
  const [{ bytes }] = fixtures;
  await withTempDir(async (dir) => {
    await run("qpdf", [await writeTemp(dir, "plain.pdf", bytes), ...KINDS["aes-256"], `${dir}/locked.pdf`]);
    const locked = await readFile(`${dir}/locked.pdf`);
    const from = locked.indexOf("stream\n") + 7;
    const cut = Buffer.from(locked);
    cut[locked.indexOf("endstream", from) - 17] ^= 0xff; // Changes the padding of the last block.
    await assert.rejects(unlock(cut), (error) => error instanceof EngineError && error.status === Status.DAMAGED);
  });
});
