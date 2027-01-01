// The page grid: thumbnails to choose, move, turn and delete.
import { number, t } from "./i18n.js";
import { PageList } from "./pages.js";
import { openPreview, renderPage } from "./preview.js";
import { sortable } from "./sortable.js";

const THUMB_PIXELS = 160;
const NEAR = "600px";

export class Organizer {
  /** `say(text)` announces a change; `onChange()` runs after every edit. */
  constructor({ grid, buttons, say, onChange }) {
    Object.assign(this, { grid, buttons, say, onChange });
    this.tiles = new Map();
    this.chosen = new Set();
    // Only thumbnails near the screen are drawn, so long documents do not fill the memory.
    this.watcher = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) this.#draw(target);
        else this.#erase(target);
      }
    }, { rootMargin: NEAR });
    sortable(grid, (from, to) => {
      const { page } = this.list.items[from];
      if (this.list.move(from, to)) this.#moved(page);
    });
    grid.addEventListener("keydown", (event) => this.#key(event));
    buttons.turn.addEventListener("click", () => this.#turn());
    buttons.delete.addEventListener("click", () => this.#delete());
    buttons.earlier.addEventListener("click", () => this.#shift(-1));
    buttons.later.addEventListener("click", () => this.#shift(1));
    buttons.undo.addEventListener("click", () => this.#travel("undo"));
    buttons.redo.addEventListener("click", () => this.#travel("redo"));
  }

  /** Shows a document. Failing to draw thumbnails does not stop the tool. */
  open(file, total) {
    this.close();
    this.list = new PageList(total);
    return this.#show(file);
  }

  /** The same document with more pages at the end. Order and rotation stay. */
  extend(file, total) {
    this.list.extend(total);
    this.preview?.destroy();
    this.preview = null;
    return this.#show(file);
  }

  async #show(file) {
    this.file = file;
    this.refresh();
    const token = (this.token = {});
    const preview = await openPreview(file).catch(() => null);
    if (this.token !== token) return preview?.destroy();
    this.preview = preview;
    for (const tile of this.tiles.values()) if (tile.near) this.#draw(tile.element);
  }

  close() {
    this.token = null;
    this.file = null;
    this.watcher.disconnect();
    this.preview?.destroy();
    this.preview = null;
    this.list = null;
    this.tiles.clear();
    this.chosen.clear();
    this.grid.replaceChildren();
  }

  refresh() {
    if (!this.list) return;
    const focused = document.activeElement?.closest?.("[data-page]")?.dataset.page;
    const elements = this.list.items.map((item, i) => {
      const tile = this.#tile(item.page);
      const chosen = this.chosen.has(item.page);
      tile.button.setAttribute("aria-pressed", String(chosen));
      tile.button.setAttribute("aria-label", t("organize.page", { page: number(item.page + 1), position: number(i + 1), turn: number(item.turn) }));
      tile.label.textContent = number(item.page + 1);
      tile.canvas.style.rotate = `${item.turn}deg`;
      return tile.element;
    });
    const same = elements.length === this.grid.children.length && elements.every((element, i) => this.grid.children[i] === element);
    if (!same) {
      this.grid.replaceChildren(...elements);
      if (focused !== undefined) this.tiles.get(Number(focused))?.button.focus();
    }
    const none = this.chosen.size === 0;
    const { buttons, list } = this;
    buttons.turn.disabled = buttons.earlier.disabled = buttons.later.disabled = none;
    buttons.delete.disabled = none || this.chosen.size >= list.items.length;
    buttons.undo.disabled = list.past.length === 0;
    buttons.redo.disabled = list.future.length === 0;
    this.onChange();
  }

  #tile(page) {
    if (this.tiles.has(page)) return this.tiles.get(page);
    const element = document.createElement("li");
    element.dataset.sort = "";
    element.dataset.page = String(page);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tile";
    const frame = document.createElement("span");
    frame.className = "frame";
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 0;
    frame.append(canvas);
    const label = document.createElement("span");
    button.append(frame, label);
    button.addEventListener("click", () => {
      if (!this.chosen.delete(page)) this.chosen.add(page);
      this.refresh();
    });
    element.append(button);
    const tile = { element, button, frame, canvas, label, near: false };
    this.tiles.set(page, tile);
    this.watcher.observe(element);
    return tile;
  }

  async #draw(element) {
    const page = Number(element.dataset.page);
    const tile = this.tiles.get(page);
    if (!tile) return;
    tile.near = true;
    if (!this.preview || tile.drawing || tile.canvas.width > 0) return;
    tile.drawing = true;
    const { pdf } = this.preview;
    let failed = false;
    try {
      const { width, height } = (await pdf.getPage(page + 1)).getViewport({ scale: 1 });
      const density = Math.min(2, devicePixelRatio || 1);
      const drawn = await renderPage(pdf, page + 1, (72 * THUMB_PIXELS * density) / Math.max(width, height));
      if (tile.near && this.tiles.get(page) === tile) {
        drawn.style.rotate = tile.canvas.style.rotate;
        tile.canvas.replaceWith(drawn);
        tile.canvas = drawn;
      }
    } catch {
      // The number under the empty frame still says which page it is.
      failed = true;
    }
    tile.drawing = false;
    // The page scrolled away and came back while it was being drawn.
    if (!failed && tile.near && tile.canvas.width === 0 && this.tiles.get(page) === tile) this.#draw(element);
  }

  #erase(element) {
    const tile = this.tiles.get(Number(element.dataset.page));
    if (!tile) return;
    tile.near = false;
    tile.canvas.width = tile.canvas.height = 0;
  }

  #turn() {
    this.list.turn(this.chosen);
    this.refresh();
    this.say(t("organize.said.turn", { count: number(this.chosen.size) }));
  }

  #delete() {
    const count = this.chosen.size;
    const at = this.list.items.findIndex(({ page }) => this.chosen.has(page));
    if (!this.list.remove(this.chosen)) return;
    this.chosen.clear();
    this.refresh();
    const next = this.list.items[Math.min(at, this.list.items.length - 1)];
    this.tiles.get(next.page).button.focus();
    this.say(t("organize.said.delete", { count: number(count), left: number(this.list.items.length) }));
  }

  #shift(step) {
    const [first] = this.chosen;
    if (this.list.shift(this.chosen, step)) this.#moved(first);
  }

  #moved(page) {
    this.refresh();
    const position = this.list.items.findIndex((item) => item.page === page) + 1;
    this.say(t("organize.said.move", { page: number(page + 1), position: number(position) }));
  }

  #travel(direction) {
    this.list[direction]();
    const present = new Set(this.list.items.map(({ page }) => page));
    for (const page of this.chosen) if (!present.has(page)) this.chosen.delete(page);
    this.refresh();
    this.say(t(`organize.said.${direction}`));
  }

  #key(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      return this.#travel(event.shiftKey ? "redo" : "undo");
    }
    const page = Number(event.target.closest("[data-page]")?.dataset.page);
    const at = this.list.items.findIndex((item) => item.page === page);
    if (at < 0) return;
    const columns = getComputedStyle(this.grid).gridTemplateColumns.split(" ").length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      const to = at + step;
      if (event.altKey) {
        if (this.list.move(at, to)) this.#moved(page);
      } else if (this.list.items[to]) {
        this.tiles.get(this.list.items[to].page).button.focus();
      }
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      if (this.chosen.size === 0) this.chosen.add(page);
      this.#delete();
    }
  }
}
