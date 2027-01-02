// Records the videos from the real page: node tools/video.mjs <en|pt-BR|es> <launch|guide>
// launch is the short film for the README and social posts. guide shows every tool, step by step, and also
// leaves one GIF per tool for docs/how-it-works. Needs ffmpeg and a built dist/.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { demoDocument, demoPhoto } from "./demo-document.mjs";
import { ffmpeg, openStage } from "./video-stage.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(root, ".toolchain/browsers");
// Loaded late: Playwright reads the variable above when it is imported.
const { chromium } = await import("@playwright/test");

const [language, kind] = process.argv.slice(2);
const script = {
  en: {
    heavy: "castles-by-moonlight.pdf", roads: ["north-road.pdf", "south-road.pdf"], photo: "castle", photos: "3 photos", files: "3 files",
    launch: { drop: "Drop a heavy PDF.", limit: "Type the size the site accepts.", work: "It shrinks inside your browser.", photos: "Internet off. Photos become a PDF.", images: "And PDF pages become JPGs.", by: "by @felipebossolani", made: "Shrink, merge, split, organize, convert. Open source, written in Blood." },
    guide: {
      shrink: ["1. Drop the PDF.", "2. Pick a strength, or type a size limit.", "3. Compare, then download."],
      merge: ["1. Drop all the files at once.", "2. Drag into order. Type the pages you want.", "3. Download one PDF."],
      split: ["1. Drop the PDF.", "2. Type the pages. Each range becomes a file.", "3. Download the ZIP."],
      organize: ["1. Drop the PDF.", "2. Drag to reorder. Select to rotate or delete.", "3. Download the new PDF."],
      photos: ["1. Drop the photos.", "2. Put them in order. Rotate if needed.", "3. Download the PDF."],
      images: ["1. Drop the PDF.", "2. Choose the pages and the image type.", "3. Download the images."],
    },
  },
  "pt-BR": {
    heavy: "castelos-ao-luar.pdf", roads: ["estrada-norte.pdf", "estrada-sul.pdf"], photo: "castelo", photos: "3 fotos", files: "3 arquivos",
    launch: { drop: "Solte um PDF pesado.", limit: "Escreva o tamanho que o site aceita.", work: "Ele encolhe dentro do seu navegador.", photos: "Sem internet. Fotos viram PDF.", images: "E páginas de PDF viram JPG.", by: "por @felipebossolani", made: "Diminua, junte, divida, organize, converta. Open source, escrito em Blood." },
    guide: {
      shrink: ["1. Solte o PDF.", "2. Escolha a força ou escreva um limite.", "3. Compare e baixe."],
      merge: ["1. Solte todos os arquivos de uma vez.", "2. Arraste para ordenar. Escreva as páginas.", "3. Baixe um PDF só."],
      split: ["1. Solte o PDF.", "2. Escreva as páginas. Cada trecho vira um arquivo.", "3. Baixe o ZIP."],
      organize: ["1. Solte o PDF.", "2. Arraste para ordenar. Selecione para girar ou apagar.", "3. Baixe o novo PDF."],
      photos: ["1. Solte as fotos.", "2. Coloque na ordem. Gire se precisar.", "3. Baixe o PDF."],
      images: ["1. Solte o PDF.", "2. Escolha as páginas e o tipo de imagem.", "3. Baixe as imagens."],
    },
  },
  es: {
    heavy: "castillos-bajo-la-luna.pdf", roads: ["camino-norte.pdf", "camino-sur.pdf"], photo: "castillo", photos: "3 fotos", files: "3 archivos",
    launch: { drop: "Suelta un PDF pesado.", limit: "Escribe el tamaño que acepta el sitio.", work: "Se reduce dentro de tu navegador.", photos: "Sin internet. Las fotos se vuelven PDF.", images: "Y las páginas de un PDF, JPG.", by: "por @felipebossolani", made: "Reduce, une, divide, organiza, convierte. Open source, escrito en Blood." },
    guide: {
      shrink: ["1. Suelta el PDF.", "2. Elige la fuerza o escribe un límite.", "3. Compara y descarga."],
      merge: ["1. Suelta todos los archivos a la vez.", "2. Arrastra para ordenar. Escribe las páginas.", "3. Descarga un solo PDF."],
      split: ["1. Suelta el PDF.", "2. Escribe las páginas. Cada tramo es un archivo.", "3. Descarga el ZIP."],
      organize: ["1. Suelta el PDF.", "2. Arrastra para ordenar. Selecciona para girar o borrar.", "3. Descarga el nuevo PDF."],
      photos: ["1. Suelta las fotos.", "2. Ponlas en orden. Gira si hace falta.", "3. Descarga el PDF."],
      images: ["1. Suelta el PDF.", "2. Elige las páginas y el tipo de imagen.", "3. Descarga las imágenes."],
    },
  },
}[language];
if (!script || !["launch", "guide"].includes(kind)) throw new Error("usage: node tools/video.mjs <en|pt-BR|es> <launch|guide>");

const text = JSON.parse(await readFile(path.join(root, `i18n/${language}.json`), "utf8"));
const port = 4191 + ["en", "pt-BR", "es"].indexOf(language) * 2 + (kind === "guide" ? 1 : 0);
const work = await mkdtemp(path.join(tmpdir(), "pagefang-video-"));
const media = path.join(root, "docs/media");
await mkdir(media, { recursive: true });
const server = spawn(process.execPath, [path.join(root, "tools/serve.mjs"), String(port)], { stdio: "ignore" });
const browser = await chromium.launch();
const open = (options) => openStage(browser, { url: `http://localhost:${port}/${text["path.home"]}`, language, ...options });
const save = async (name, bytes) => {
  const file = path.join(work, name);
  await writeFile(file, await bytes);
  return file;
};
const gif = (video, width, fps) => ffmpeg("-i", video, "-vf",
  `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
  video.replace(/mp4$/, "gif"));
const DONE = "#view-result:not([hidden])";
// Pages are counted from 0 in the grid.
const drawn = (page, count) => page.waitForFunction((least) => [...document.querySelectorAll("#page-grid canvas")].filter((canvas) => canvas.width > 0).length >= least, count);

async function start(s) {
  await s.click("#start");
  await s.page.waitForFunction(() => document.querySelector("#view-options").hidden);
  await s.page.evaluate(() => scrollTo(0, 0));
}

async function launch({ heavy, roads, photos }) {
  const s = await open({ colorScheme: "dark", card: script.launch });
  const { page } = s;
  s.speed(1);
  await s.caption(script.launch.drop);
  await s.sleep(700);
  await s.drop([heavy], path.basename(heavy), 900);
  await s.caption(script.launch.limit);
  await s.click("input[name=strength][value=fit]", 450);
  await s.type("#shrink-limit", "10");
  await start(s);
  await s.caption(script.launch.work);
  s.fit(3.4);
  await page.waitForSelector("#compare canvas");
  s.speed(1);
  await s.caption(null);
  await s.glide([1130, 420], 500);
  await s.sleep(1300);

  // The network goes away; the page does not care.
  const again = async (caption) => {
    s.speed(0);
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator("#view-result .other-file").click();
    await s.caption(caption);
    await s.sleep(400);
  };
  await s.context.setOffline(true);
  await again(script.launch.photos);
  s.speed(1);
  await s.sleep(500);
  await s.drop(photos, script.photos, 600);
  s.speed(0);
  await drawn(page, 3);
  await s.scrollTo("#tool-organize", "start", 50);
  s.speed(1);
  await s.click("[data-page='1'] button");
  await s.click("#page-turn");
  await s.sleep(400);
  await start(s);
  s.fit(0.7);
  await page.waitForSelector(DONE);
  s.speed(1);
  await s.sleep(900);

  await again(script.launch.images);
  s.speed(1);
  await s.sleep(300);
  await s.drop([roads[0]], path.basename(roads[0]), 600);
  await s.click("input[name=tool][value=images] + span");
  await s.sleep(300);
  await start(s);
  s.fit(0.7);
  await page.waitForSelector(DONE);
  s.speed(1);
  await s.sleep(1100);
  await page.evaluate(() => window.demo.end());
  await s.sleep(2400);
  const video = path.join(media, `pagefang-${language}.mp4`);
  await s.save(video);
  await s.close();
  await gif(video, 640, 10);
}

// What happens between dropping the files and pressing the main button.
const CHAPTERS = {
  shrink: async (s) => {
    await s.click("input[name=strength][value=fit]");
    await s.type("#shrink-limit", "5");
  },
  merge: async (s) => {
    await s.click("input[name=tool][value=merge] + span");
    await s.scrollTo("#tool-merge", "center", 300);
    await s.drag("#merge-list li:nth-child(3) strong", "#merge-list li:nth-child(1)");
    await s.sleep(300);
    await s.type("#merge-list li:nth-child(2) input", "1-2");
  },
  split: async (s) => {
    await s.click("input[name=tool][value=split] + span");
    await s.type("#split-ranges", "1-3, 5");
  },
  organize: async (s) => {
    await s.click("input[name=tool][value=organize] + span");
    await drawn(s.page, 4);
    await s.scrollTo("#tool-organize", "start", 350);
    await s.drag("[data-page='3'] button", "[data-page='0'] button");
    await s.sleep(300);
    await s.click("[data-page='1'] button");
    await s.click("#page-turn");
    await s.sleep(300);
    await s.click("[data-page='1'] button", 300);
    await s.click("[data-page='2'] button", 300);
    await s.click("#page-delete");
  },
  photos: async (s) => {
    await drawn(s.page, 3);
    await s.scrollTo("#tool-organize", "start", 350);
    await s.click("[data-page='1'] button");
    await s.click("#page-turn");
    await s.sleep(300);
    await s.drag("[data-page='2'] button", "[data-page='0'] button");
  },
  images: async (s) => {
    await s.click("input[name=tool][value=images] + span");
    await s.type("#image-pages", "1-2");
    await s.click("input[name=image-type][value='image/png']");
  },
};

async function chapter(tool, files, label) {
  const s = await open({ colorScheme: "light" });
  const { page } = s;
  const say = (step) => s.caption(script.guide[tool][step], text[`map.${tool}`]);
  s.speed(0);
  await say(0);
  await s.sleep(300);
  s.speed(1);
  await s.sleep(900);
  await s.drop(files, label);
  await s.sleep(500);
  await say(1);
  await s.sleep(500);
  await CHAPTERS[tool](s);
  await s.sleep(500);
  await start(s);
  s.fit(1.6);
  await page.waitForSelector(tool === "shrink" ? "#compare canvas" : DONE);
  s.speed(1);
  await say(2);
  await s.sleep(700);
  if (tool === "shrink") {
    await s.scrollTo(".compare-controls", "start", 500);
    const slider = await page.locator("#slider").boundingBox();
    const along = (share) => [slider.x + 8 + (slider.width - 16) * share, slider.y + slider.height / 2];
    await s.glide(along(0.5), 400);
    await page.mouse.down();
    await s.glide(along(0.9), 550);
    await s.glide(along(0.2), 700);
    await page.mouse.up();
    await s.sleep(300);
  }
  await s.click("#download", 500);
  await s.sleep(1300);
  const video = path.join(work, `how-${tool}-${language}.mp4`);
  await s.save(video);
  await s.close();
  return video;
}

async function guide({ heavy, roads, photos }) {
  const jobs = [
    ["shrink", [heavy], path.basename(heavy)],
    ["merge", [...roads, photos[0]], script.files],
    ["split", [heavy], path.basename(heavy)],
    ["organize", [heavy], path.basename(heavy)],
    ["photos", photos, script.photos],
    ["images", [roads[0]], path.basename(roads[0])],
  ];
  const videos = [];
  for (let i = 0; i < jobs.length; i += 2) videos.push(...await Promise.all(jobs.slice(i, i + 2).map((job) => chapter(...job))));
  await Promise.all(videos.map(async (video) => {
    await gif(video, 720, 8);
    await writeFile(path.join(media, path.basename(video, "mp4") + "gif"), await readFile(video.replace(/mp4$/, "gif")));
  }));
  const list = await save("videos.txt", videos.map((video) => `file '${video}'`).join("\n"));
  await ffmpeg("-f", "concat", "-safe", "0", "-i", list, "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-movflags", "+faststart", path.join(media, `how-it-works-${language}.mp4`));
}

try {
  const [heavy, one, two] = await Promise.all([kind === "launch" ? 30 : 8, 3, 4].map((pages, i) => demoDocument(browser, language, pages, i * 5)));
  // The second photo is sideways, so that turning it makes sense.
  const photos = await Promise.all([11, 6, 9].map((seed, i) => demoPhoto(browser, seed, i === 1)));
  await (kind === "launch" ? launch : guide)({
    heavy: await save(script.heavy, heavy),
    roads: [await save(script.roads[0], one), await save(script.roads[1], two)],
    photos: await Promise.all(photos.map((bytes, i) => save(`${script.photo}-${i + 1}.jpg`, bytes))),
  });
} finally {
  await browser.close();
  server.kill();
  await rm(work, { recursive: true, force: true });
}
