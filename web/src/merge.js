// The list of files to join: order, page ranges, and removal.
import { number, size, t } from "./i18n.js";
import { sortable } from "./sortable.js";

export class MergeList {
  /** `items` is a list of { file, report, range }, owned by the caller. */
  constructor({ list, say, onChange }) {
    Object.assign(this, { list, say, onChange, items: [] });
    sortable(list, (from, to) => this.#move(from, to));
  }

  show(items) {
    this.items = items;
    this.refresh();
  }

  refresh() {
    this.list.replaceChildren(...this.items.map((item, i) => this.#row(item, i)));
    this.onChange();
  }

  #move(from, to, focus) {
    if (to < 0 || to >= this.items.length) return;
    const [item] = this.items.splice(from, 1);
    this.items.splice(to, 0, item);
    this.refresh();
    if (focus) {
      const buttons = this.list.children[to].querySelectorAll("button");
      const wanted = buttons[focus === "up" ? 0 : 1];
      (wanted.disabled ? buttons[focus === "up" ? 1 : 0] : wanted).focus();
    }
    this.say(t("merge.said.move", { name: item.file.name, position: number(to + 1) }));
  }

  #row(item, i) {
    const row = document.createElement("li");
    row.dataset.sort = "";
    const about = document.createElement("div");
    about.className = "about-file";
    const name = document.createElement("strong");
    name.textContent = item.file.name;
    const info = document.createElement("small");
    info.textContent = t(item.report.pages === 1 ? "file.info.one" : "file.info", { size: size(item.file.size), pages: number(item.report.pages) });
    about.append(name, info);

    const label = document.createElement("label");
    label.append(t("merge.range"));
    const input = document.createElement("input");
    input.type = "text";
    input.autocomplete = "off";
    input.placeholder = t("merge.range.all");
    input.value = item.range;
    input.setAttribute("aria-label", `${t("merge.range")}: ${item.file.name}`);
    input.addEventListener("input", () => {
      item.range = input.value;
      this.onChange();
    });
    label.append(input);
    item.input = input;

    const button = (key, symbol, disabled, action) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "square";
      element.dataset.noDrag = "";
      element.disabled = disabled;
      element.textContent = symbol;
      element.setAttribute("aria-label", `${t(key)}: ${item.file.name}`);
      element.addEventListener("click", action);
      return element;
    };
    const tools = document.createElement("div");
    tools.className = "row-tools";
    tools.append(
      button("merge.up", "↑", i === 0, () => this.#move(i, i - 1, "up")),
      button("merge.down", "↓", i === this.items.length - 1, () => this.#move(i, i + 1, "down")),
      button("merge.remove", "×", this.items.length === 1, () => {
        this.items.splice(i, 1);
        this.refresh();
        this.list.children[Math.min(i, this.items.length - 1)].querySelector("input").focus();
        this.say(t("merge.said.remove", { name: item.file.name }));
      }),
    );
    row.append(about, label, tools);
    return row;
  }
}
