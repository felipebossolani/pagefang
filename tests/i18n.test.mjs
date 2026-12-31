import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = async (lang) => JSON.parse(await readFile(new URL(`../i18n/${lang}.json`, import.meta.url), "utf8"));
const slots = (text) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();

for (const lang of ["pt-BR", "es"]) {
  test(`Should_HaveEveryText_When_LanguageIs_${lang}`, async () => {
    const [english, translated] = await Promise.all([read("en"), read(lang)]);
    assert.deepEqual(Object.keys(translated).sort(), Object.keys(english).sort());
    for (const [key, text] of Object.entries(translated)) {
      assert.ok(text.trim(), key);
      assert.deepEqual(slots(text), slots(english[key]), key);
    }
  });
}
