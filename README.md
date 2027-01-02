# PageFang

[English](README.md) · [Português](README.pt-BR.md) · [Español](README.es.md)

Shrink, merge, split and organize PDFs, and turn photos into PDF and pages into images, in your browser, without uploading them. The engine is written in [Blood](https://github.com/anomalyco/blood) and runs as WebAssembly.

Formerly PDFang.

![The name PageFang PDF, with two fangs biting a sheet of paper](web/cards/en.png)

**[Open PageFang](https://pagefang.com/)** · [Watch the video](docs/media/pagefang-en.mp4) · [How it works](docs/how-it-works.md)

**Status:** early version. All the tools work, also offline. See the [changelog](CHANGELOG.md).

![A PDF is dropped on the page and bitten by two fangs. Then, with the internet off, photos become a PDF and pages become JPGs](docs/media/pagefang-en.gif)

## What it does

- **Shrink:** **Nibble** changes no pixel. **Bite** brings images to about 150 dpi. **Drain** goes to about 100 dpi, and photos look softer. Or type a size limit, and it uses the gentlest strength that fits.
- **Merge:** several files, in any order, with page ranges for each one.
- **Split:** chosen ranges, every few pages, one file per page, or parts up to a size, in a ZIP.
- **Organize:** drag, rotate and delete pages, with undo and redo. Works with mouse, touch and keyboard.
- **Photos to PDF:** JPG and PNG, one per page, in full quality and without the location and camera data stored in them.
- **PDF to JPG or PNG:** the pages you choose, for screens or for printing. Each image is opened again and compared with the drawn page. If a JPG would blur colored text, that page comes as PNG.
- In a PDF, text, vectors and fonts are never turned into images. Forms, bookmarks, links, attachments and tags are kept.
- When something cannot go along in a merge or a split, such as attachments or forms, the page says so before you start.
- Before offering a download, it reads the new file back, compares it with the original, and draws sampled pages of both. If something does not match, there is no download.
- Signed files, and files with restrictions, need your explicit confirmation. Files that ask for a password and damaged files are refused with a reason.
- The browser itself stops the page and its workers from loading from, or sending to, any other server; that rule does not cover links you click, browser extensions or WebRTC.
- No uploads, accounts, cookies, ads or analytics. English, Portuguese and Spanish.

## Feedback

Found a problem or missing something? [Open an issue](https://github.com/felipebossolani/pagefang/issues/new/choose). Issues are public, so do not attach private documents. The links on the site fill in only the version, the language, the tool and the error.

## Run it

You need Node.js 22 or newer, clang 16 or newer, wasm-ld and **Blood 0.0.30** (pinned).

| Command | What it does |
|---|---|
| `npm ci` | Installs the development tools |
| `npm run build:engine` | Compiles the engine to WebAssembly |
| `npm run build:web` | Assembles the site in `dist/` |
| `npm run serve` | Serves it at http://localhost:4173 |
| `npm test` | Tests the engine with qpdf and Poppler |
| `npm run test:browser` | Tests the page in real browsers |

## Numbers

- Engine: 331 KB gzipped, no WASM imports.
- Out of 2,616 files in the veraPDF corpus, 2,610 passed at every strength and 6 were refused with a reason (damaged or not a PDF).

More in [PDF support](docs/pdf-support.md), [benchmarks](docs/benchmarks.md) and [decisions](docs/decisions.md).

## Credits

Created by Felipe Bossolani: [X](https://x.com/felipebossolani), [GitHub](https://github.com/felipebossolani).

Previews, and the images made from pages, are drawn by [PDF.js](https://github.com/mozilla/pdf.js). Type set in [Archivo](https://github.com/Omnibus-Type/Archivo).

## License

[MIT](LICENSE), copyright 2026 Felipe Bossolani. Third-party notices are in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
