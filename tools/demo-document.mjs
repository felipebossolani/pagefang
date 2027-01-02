// Draws a fictional travel guide as a heavy scanned PDF. Used only for the videos.
import { draw, jpegImage, simple } from "../tests/lib/fixtures.mjs";

const TEXT = {
  en: { title: "Castles by moonlight", place: ["The north gate", "Fog on the pass", "The old bell tower", "Last inn before dawn"], body: "Every place in this guide is invented. The road climbs through the pines, and the lamps go out one by one. Bring a coat, good shoes and a map that you do not trust too much. The keeper opens the gate at nightfall and closes it when the first rooster sings. " },
  "pt-BR": { title: "Castelos ao luar", place: ["O portão norte", "Neblina na serra", "A torre do sino", "A última pousada"], body: "Todos os lugares deste guia são inventados. A estrada sobe entre os pinheiros, e os lampiões se apagam um a um. Leve um casaco, bons sapatos e um mapa em que você não confie demais. O zelador abre o portão ao anoitecer e fecha quando canta o primeiro galo. " },
  es: { title: "Castillos bajo la luna", place: ["La puerta norte", "Niebla en el paso", "La torre de la campana", "La última posada"], body: "Todos los lugares de esta guía son inventados. El camino sube entre los pinos y los faroles se apagan uno a uno. Lleva un abrigo, buen calzado y un mapa del que no te fíes demasiado. El guardián abre la puerta al anochecer y la cierra cuando canta el primer gallo. " },
};

/** Runs in the browser: a night landscape with ridges, fog, a castle and film grain. */
function paint({ seed, width, height }) {
  const canvas = document.querySelector("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  let state = seed * 7919 + 17;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const palettes = [["#0b1633", "#35518a", "#c9b79a"], ["#1b0f2e", "#7a3350", "#e79a62"], ["#071f2b", "#1f6472", "#cfd8b0"], ["#1a1026", "#4a3f7d", "#d7a7a0"]];
  const [top, middle, low] = palettes[seed % 4];
  const sky = g.createLinearGradient(0, 0, 0, height * 0.75);
  sky.addColorStop(0, top);
  sky.addColorStop(0.6, middle);
  sky.addColorStop(1, low);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);
  for (let i = 0; i < 260; i++) {
    g.globalAlpha = random() * 0.8;
    g.fillStyle = "#fff";
    const r = 0.6 + random() * 2.2;
    g.fillRect(random() * width, random() * height * 0.45, r, r);
  }
  g.globalAlpha = 1;
  const [mx, my, mr] = [width * (0.25 + random() * 0.5), height * 0.24, width * 0.09];
  const glow = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 5);
  glow.addColorStop(0, "rgba(255,244,214,.55)");
  glow.addColorStop(1, "rgba(255,244,214,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, width, height);
  g.fillStyle = "#fbf1d8";
  g.beginPath();
  g.arc(mx, my, mr, 0, 7);
  g.fill();
  const mix = (a, b, t) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)).join()})`;
  const ridges = 6;
  for (let layer = 0; layer < ridges; layer++) {
    const t = layer / (ridges - 1);
    const base = height * (0.5 + t * 0.36);
    const waves = Array.from({ length: 7 }, (_, i) => [2 ** i * (0.6 + random() * 0.5), random() * 7, (height * 0.075) / 1.75 ** i]);
    const at = (x) => base + waves.reduce((sum, [f, p, a]) => sum + Math.sin((x / width) * f * 3 + p) * a, 0);
    g.fillStyle = mix(middle, "#05060a", 0.25 + t * 0.72);
    if (layer === 3) {
      const cx = width * (mx > width / 2 ? 0.28 : 0.68);
      const y = at(cx) + height * 0.03;
      const u = width * 0.017;
      for (const [dx, w, h] of [[-5, 3, 9], [-2, 5, 13], [3, 2.4, 18], [5.4, 4, 8], [9, 2, 12]]) {
        g.fillRect(cx + dx * u, y - h * u, w * u, h * u + height * 0.05);
        g.beginPath();
        g.moveTo(cx + (dx - 0.4) * u, y - h * u);
        g.lineTo(cx + (dx + w / 2) * u, y - (h + w * 1.5) * u);
        g.lineTo(cx + (dx + w + 0.4) * u, y - h * u);
        g.fill();
      }
      const wall = g.fillStyle;
      g.fillStyle = "#ffcf7a";
      for (const [dx, dy] of [[-4, 6], [-0.5, 9], [1.2, 6], [4, 13], [7, 5], [9.8, 8]]) g.fillRect(cx + dx * u, y - dy * u, u * 0.5, u * 0.95);
      g.fillStyle = wall;
    }
    g.beginPath();
    g.moveTo(0, height);
    for (let x = 0; x <= width; x += 3) g.lineTo(x, at(x));
    g.lineTo(width, height);
    g.fill();
    if (layer >= 4) {
      for (let x = 0; x < width; x += width * (0.006 + random() * 0.012)) {
        const h = height * (0.02 + random() * 0.035) * (layer - 3);
        g.beginPath();
        g.moveTo(x, at(x) - h);
        g.lineTo(x + h * 0.2, at(x) + 6);
        g.lineTo(x - h * 0.2, at(x) + 6);
        g.fill();
      }
    }
    const fog = g.createLinearGradient(0, base - height * 0.04, 0, base + height * 0.12);
    fog.addColorStop(0, "rgba(220,225,235,0)");
    fog.addColorStop(1, `rgba(220,225,235,${0.2 * (1 - t)})`);
    g.fillStyle = fog;
    g.fillRect(0, base - height * 0.04, width, height * 0.16);
  }
  const pixels = g.getImageData(0, 0, width, height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = (random() + random() - 1) * 15;
    for (let c = 0; c < 3; c++) pixels.data[i + c] += n;
  }
  g.putImageData(pixels, 0, 0);
}

/** A photo of an invented castle. `sideways` stores it lying down, as a badly held phone does. */
export async function demoPhoto(browser, seed, sideways = false) {
  const page = await browser.newPage();
  await page.setContent("<canvas></canvas>");
  await page.evaluate(paint, { seed, width: 2400, height: 1800 });
  const data = await page.evaluate((lying) => {
    const source = document.querySelector("canvas");
    if (!lying) return source.toDataURL("image/jpeg", 0.9);
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [source.height, source.width];
    const g = canvas.getContext("2d");
    g.translate(0, canvas.height);
    g.rotate(-Math.PI / 2);
    g.drawImage(source, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.9);
  }, sideways);
  await page.close();
  return Buffer.from(data.split(",")[1], "base64");
}

/** `offset` changes the pictures, so that two documents do not look the same. */
export async function demoDocument(browser, language, pages, offset = 0) {
  const text = TEXT[language];
  const scans = await Promise.all([0, 1, 2, 3].map(async (first) => {
    const page = await browser.newPage({ viewport: { width: 827, height: 1169 }, deviceScaleFactor: 3 });
    const done = [];
    for (let i = first; i < pages; i += 4) {
      const cover = i === 0;
      const title = cover ? text.title : text.place[(i - 1) % 4];
      await page.setContent(`<style>
        body { margin: 0; width: 827px; height: 1169px; overflow: hidden; background: #f4efe4; color: #1c1715; font: 17px/1.55 Georgia, "Liberation Serif", serif; }
        canvas { display: block; width: 827px; height: ${cover ? 1169 : 620}px; }
        h1 { margin: ${cover ? 0 : "40px 64px 18px"}; font-size: ${cover ? 92 : 46}px; line-height: 1; ${cover ? "position:absolute;left:64px;right:64px;bottom:72px;color:#fff" : ""} }
        p { margin: 0 64px; columns: 2; column-gap: 34px; }
      </style><canvas></canvas><h1>${title}</h1>${cover ? "" : `<p>${text.body.repeat(4)}</p>`}`);
      await page.evaluate(paint, { seed: i + 1 + offset, width: 2480, height: cover ? 3508 : 1860 });
      done.push([i, await page.screenshot({ type: "jpeg", quality: 93 })]);
    }
    await page.close();
    return done;
  }));
  const [width, height] = [827 * 3, 1169 * 3];
  return simple({
    pages: scans.flat().sort((a, b) => a[0] - b[0]).map(([, bytes]) => (b) => ({
      content: draw("Im", 595, 842).replace(/^q .*? cm/, "q 595 0 0 842 0 0 cm"),
      resources: `/XObject << /Im ${jpegImage(b, bytes, width, height, "/DeviceRGB")} 0 R >>`,
    })),
  }).bytes;
}
