// Turns a changelog file into HTML. Understands only what those files use: headings, paragraphs, lists,
// **bold**, `code` and [links](https://...).
export const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const inline = (text) => escape(text)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/\[([^\]]+)\]\((https:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

function release(text, lang) {
  const match = /^(\S+) \((\d{4}-\d\d-\d\d)\)$/.exec(text);
  if (!match) throw new Error(`a release needs a version and a date: ${text}`);
  const [, version, date] = match;
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(date));
  return `<h2 id="v${version}">${version} <time datetime="${date}">${day}</time></h2>`;
}

export function changelogHtml(markdown, lang) {
  return markdown.trim().split(/\n{2,}/).map((block) => {
    if (block.startsWith("# ")) return `<h1>${inline(block.slice(2))}</h1>`;
    if (block.startsWith("## ")) return release(block.slice(3), lang);
    if (block.startsWith("- ")) return `<ul>${block.slice(2).split("\n- ").map((item) => `<li>${inline(item)}</li>`).join("")}</ul>`;
    return `<p>${inline(block)}</p>`;
  }).join("\n      ");
}
