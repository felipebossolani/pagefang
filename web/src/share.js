// The card people can share. It is drawn from two sizes and nothing else, so no file name, page
// content or thumbnail can end up in it.
import { number, size, t } from "./i18n.js";

const WIDTH = 1200;
const HEIGHT = 630;
const SHEET = { x: 90, y: 282 };
const JAW = { x: 170, y: 40, scale: 860 / 397 };
const INK = "#17100f";
const PAPER = "#f3ebdd";
const BLOOD = "#b00d20";
const NIGHT = "#0c090a";
const SITE = "https://felipebossolani.github.io/pdfang/";

const percentOf = ({ before, after }) => number(1 - after / before, { style: "percent", maximumFractionDigits: 0 });

/** `sizes` is { before, after }, in bytes. */
export const shareText = (sizes) => t("share.text", { before: size(sizes.before), after: size(sizes.after), percent: percentOf(sizes) });

/** Opened only when the person clicks it; it carries the text above and the address of the site. */
export const postUrl = (sizes) => `https://x.com/intent/post?${new URLSearchParams({ text: shareText(sizes), url: SITE })}`;

/** The name of the site, taken from the page so it is drawn in one place only. */
function drawJaw(context) {
  const jaw = document.querySelector(".jaw");
  context.save();
  context.translate(JAW.x, JAW.y);
  context.scale(JAW.scale, JAW.scale);
  context.fillStyle = BLOOD;
  for (const hole of jaw.querySelectorAll(".holes ellipse")) {
    const [cx, cy, rx, ry] = ["cx", "cy", "rx", "ry"].map((name) => Number(hole.getAttribute(name)));
    context.beginPath();
    context.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
    context.fill();
  }
  context.clip(new Path2D(jaw.querySelector("#bite path").getAttribute("d")));
  context.fillStyle = PAPER;
  context.strokeStyle = NIGHT;
  context.lineWidth = 3;
  for (const letter of jaw.querySelectorAll(".letters path")) {
    const shape = new Path2D(letter.getAttribute("d"));
    const moved = letter.transform.baseVal.consolidate()?.matrix;
    context.save();
    if (moved) context.translate(moved.e, moved.f);
    context.stroke(shape);
    context.fill(shape, "evenodd");
    context.restore();
  }
  context.restore();
}

/** Writes centered text, smaller if it would not fit. */
function write(context, text, y, pixels, weight, color) {
  context.fillStyle = color;
  for (let now = pixels; ; now -= 4) {
    context.font = `${weight} ${now}px Archivo, sans-serif`;
    if (now <= 20 || context.measureText(text).width <= WIDTH - 2 * SHEET.x - 60) break;
  }
  context.fillText(text, WIDTH / 2, y);
}

export async function shareCard(sizes) {
  await document.fonts.load("900 100px Archivo");
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  context.fillStyle = NIGHT;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = PAPER;
  context.fillRect(SHEET.x, SHEET.y, WIDTH - 2 * SHEET.x, HEIGHT - SHEET.y);
  drawJaw(context);
  context.textAlign = "center";
  // Safari ignores this and draws the normal width, which write() still makes fit.
  context.fontStretch = "extra-condensed";
  write(context, `${size(sizes.before)} → ${size(sizes.after)}`, 468, 104, 900, INK);
  write(context, t("result.percent", { percent: percentOf(sizes) }), 530, 46, 800, BLOOD);
  write(context, `felipebossolani.github.io/pdfang · ${t("meta.by")}`, 590, 28, 700, INK);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no image"))), "image/png"));
}
