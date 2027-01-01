// Turns our own Markdown into HTML. Understands only what the changelog and the articles use: headings,
// paragraphs, lists, tables, **bold**, `code` and [links](https://...).
export const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const inline = (text) => escape(text)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/\[([^\]]+)\]\((https:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

const list = (tag, items) => `<${tag}>${items.map((item) => `<li>${inline(item)}</li>`).join("")}</${tag}>`;

function table(rows) {
  const [head, , ...body] = rows.map((row) => row.slice(1, -1).split("|").map((cell) => inline(cell.trim())));
  const line = ([first, ...rest], tag) => `<tr><th scope="${tag === "th" ? "col" : "row"}">${first}</th>${rest.map((cell) => (tag === "th" ? `<th scope="col">${cell}</th>` : `<td>${cell}</td>`)).join("")}</tr>`;
  return `<div class="table" tabindex="0"><table><thead>${line(head, "th")}</thead><tbody>${body.map((row) => line(row, "td")).join("")}</tbody></table></div>`;
}

function block(text) {
  const [, marks, heading] = /^(#{1,3}) (.+)$/.exec(text) ?? [];
  if (marks) return `<h${marks.length}>${inline(heading)}</h${marks.length}>`;
  const lines = text.split("\n");
  if (text.startsWith("- ")) return list("ul", lines.map((line) => line.slice(2)));
  if (text.startsWith("1. ")) return list("ol", lines.map((line) => line.replace(/^\d+\. /, "")));
  if (text.startsWith("|")) return table(lines);
  return `<p>${inline(text)}</p>`;
}

const blocks = (markdown) => markdown.trim().split(/\n{2,}/);

export const articleHtml = (markdown) => blocks(markdown).map(block).join("\n        ");
export const articleTitle = (markdown) => /^# (.+)$/m.exec(markdown)[1];

function release(text, lang) {
  const match = /^(\S+) \((\d{4}-\d\d-\d\d)\)$/.exec(text);
  if (!match) throw new Error(`a release needs a version and a date: ${text}`);
  const [, version, date] = match;
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(date));
  return `<h3>${version} <time datetime="${date}">${day}</time></h3>`;
}

/** Only the releases: the title and the note above them are for people reading the file. */
export const changelogHtml = (markdown, lang) => blocks(markdown.slice(markdown.indexOf("\n## ")))
  .map((text) => (text.startsWith("## ") ? release(text.slice(3), lang) : block(text))).join("");
