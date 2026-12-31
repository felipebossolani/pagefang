// Drag to reorder with mouse, pen or finger. Every list also has buttons that do the same.

const MOUSE_SLACK = 6;
const TOUCH_HOLD_MS = 300;
const EDGE = 72;
const SCROLL_STEP = 14;

/** Items are the `[data-sort]` children of `list`. Calls `onMove(from, to)` when one is dropped. */
export function sortable(list, onMove) {
  let drag = null;
  let swallowClick = false;
  const items = () => [...list.querySelectorAll("[data-sort]")];
  const clearMarks = () => items().forEach((item) => item.classList.remove("drop-before", "drop-after"));

  function lift() {
    drag.active = true;
    drag.item.classList.add("lifted");
    drag.frame = requestAnimationFrame(scrollAtEdges);
  }

  function scrollAtEdges() {
    if (!drag?.active) return;
    if (drag.y < EDGE) scrollBy(0, -SCROLL_STEP);
    else if (drag.y > innerHeight - EDGE) scrollBy(0, SCROLL_STEP);
    drag.frame = requestAnimationFrame(scrollAtEdges);
  }

  function follow() {
    drag.item.style.translate = `${drag.x - drag.startX}px ${drag.y - drag.startY + scrollY - drag.scroll}px`;
    clearMarks();
    const all = items();
    const from = all.indexOf(drag.item);
    const over = document.elementsFromPoint(drag.x, drag.y).map((element) => element.closest("[data-sort]")).find((item) => item && item !== drag.item && list.contains(item));
    drag.to = over ? all.indexOf(over) : from;
    over?.classList.add(drag.to > from ? "drop-after" : "drop-before");
  }

  function finish(drop) {
    if (!drag) return;
    const { item, active, to, timer, frame } = drag;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    const from = items().indexOf(item);
    item.classList.remove("lifted");
    item.style.removeProperty("translate");
    clearMarks();
    drag = null;
    if (!active) return;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; });
    if (drop && to !== undefined && to !== from) onMove(from, to);
  }

  list.addEventListener("pointerdown", (event) => {
    const item = event.target.closest("[data-sort]");
    if (!item || drag || event.button !== 0 || event.target.closest("input, [data-no-drag]")) return;
    drag = { item, id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, scroll: scrollY, touch: event.pointerType === "touch" };
    if (drag.touch) drag.timer = setTimeout(() => drag && lift(), TOUCH_HOLD_MS);
  });
  addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.id) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.active && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > MOUSE_SLACK) {
      // A finger that moves before the hold is scrolling the page.
      if (drag.touch) return finish(false);
      lift();
    }
    if (drag.active) follow();
  });
  addEventListener("pointerup", (event) => { if (event.pointerId === drag?.id) finish(true); });
  addEventListener("pointercancel", (event) => { if (event.pointerId === drag?.id) finish(false); });
  addEventListener("keydown", (event) => { if (event.key === "Escape") finish(false); });
  list.addEventListener("touchmove", (event) => { if (drag?.active) event.preventDefault(); }, { passive: false });
  list.addEventListener("contextmenu", (event) => { if (drag?.touch) event.preventDefault(); });
  list.addEventListener("click", (event) => {
    if (!swallowClick) return;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
}
