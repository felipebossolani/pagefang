import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { changelogHtml } from "../tools/changelog.mjs";

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), "utf8");
/** The releases, and the kind of each line in order: what has to be equal in every language. */
const shape = (text) => text.split("\n").filter(Boolean).map((line) => (line.startsWith("## ") ? line : /^(- |# |)/.exec(line)[0]));

test("Should_NameTheCurrentVersion_When_ReadingTheNewestEntry", async () => {
  const { version } = JSON.parse(await read("package.json"));
  assert.equal(/^## (\S+)/m.exec(await read("CHANGELOG.md"))[1], version);
});

for (const lang of ["pt-BR", "es"]) {
  test(`Should_HaveEveryRelease_When_ChangelogIs_${lang}`, async () => {
    assert.deepEqual(shape(await read(`changelog/${lang}.md`)), shape(await read("CHANGELOG.md")));
  });
}

test("Should_EscapeHtml_When_ChangelogHasMarkup", () => {
  assert.equal(changelogHtml("# Title\n\n## 1.0.0 (2027-01-01)\n\na <b> **c** `d`", "en"), '<h3>1.0.0 <time datetime="2027-01-01">January 1, 2027</time></h3><p>a &lt;b&gt; <strong>c</strong> <code>d</code></p>');
});
