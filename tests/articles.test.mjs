import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { articleHtml } from "../tools/markdown.mjs";

const read = (name) => readFile(new URL(`../articles/${name}`, import.meta.url), "utf8");
/** The kind and size of every block in order, and the numbers in tables: what has to be equal in every language. */
const shape = (markdown) => markdown.trim().split(/\n{2,}/).map((block) => [/^(#+|-|1\.|\||)/.exec(block)[0], block.split("\n").length, block.startsWith("|") ? block.replaceAll(",", ".").match(/\d+\.\d+/g) : null]);

for (const name of (await readdir(new URL("../articles/en/", import.meta.url)))) {
  for (const lang of ["pt-BR", "es"]) {
    test(`Should_MatchTheEnglishArticle_When_Reading_${lang}_${name}`, async () => {
      assert.deepEqual(shape(await read(`${lang}/${name}`)), shape(await read(`en/${name}`)));
    });
  }
}

test("Should_MakeATable_When_RowsHavePipes", () => {
  assert.equal(articleHtml("| | A |\n|---|---|\n| b | <1> |"),
    '<div class="table" tabindex="0"><table><thead><tr><th scope="col"></th><th scope="col">A</th></tr></thead><tbody><tr><th scope="row">b</th><td>&lt;1&gt;</td></tr></tbody></table></div>');
});
