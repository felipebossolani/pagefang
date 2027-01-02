# How PageFang works

[English](how-it-works.md) · [Português](how-it-works.pt-BR.md) · [Español](how-it-works.es.md)

Every tool follows the same three steps: drop the file, say what you want, download the result. The documents shown here are invented.

**[Watch everything in one minute](media/how-it-works-en.mp4)**

## Compress PDF

1. Drop a PDF on the page, or choose it.
2. Pick a strength. **Bite** is the default and is good for reading and everyday printing. If a site has a size limit, choose **Fit a limit** and type it.
3. Slide between before and after at 100%, then download.

[Open this tool](https://pagefang.com/compress-pdf/)

![Recording of the tool: Compress PDF](media/how-shrink-en.gif)

## Merge PDF

1. Drop all the files at once. Photos can go along with PDFs.
2. Drag them into order, or use the arrows. To use only some pages of a file, type them, as in `1-3, 5`.
3. Click **Merge** and download one PDF.

[Open this tool](https://pagefang.com/merge-pdf/)

![Recording of the tool: Merge PDF](media/how-merge-en.gif)

## Split PDF

1. Drop a PDF and choose **Split**.
2. Type the pages. Each range becomes a file: `1-3, 5` makes two. You can also cut every few pages, make one file per page, or set the largest size of each part.
3. Click **Split**. Several files come in a ZIP.

[Open this tool](https://pagefang.com/split-pdf/)

![Recording of the tool: Split PDF](media/how-split-en.gif)

## Organize pages

1. Drop a PDF and choose **Organize**.
2. Drag pages to reorder them. Select one or more to rotate or delete. Every step can be undone, and everything also works with the keyboard.
3. Click **Create the new PDF** and download it.

[Open this tool](https://pagefang.com/organize-pdf/)

![Recording of the tool: Organize pages](media/how-organize-en.gif)

## JPG to PDF

1. Drop JPG or PNG photos. On a phone, pick them from the gallery.
2. Put them in order and rotate the ones lying down.
3. Click **Create the PDF**. Each photo is a page, in full quality, without the place and camera stored in it.

[Open this tool](https://pagefang.com/jpg-to-pdf/)

![Recording of the tool: JPG to PDF](media/how-photos-en.gif)

## PDF to JPG

1. Drop a PDF and choose **To JPG**.
2. Type the pages, or leave it empty for all. Choose JPG or PNG, and screen or printing.
3. Click **Create the images**. On a phone, they can also be shared straight to another app.

[Open this tool](https://pagefang.com/pdf-to-jpg/)

![Recording of the tool: PDF to JPG](media/how-images-en.gif)

## What happens to your file

1. **The browser opens it.** The page reads the file from your device. It is not uploaded, and the browser blocks the page from connecting to other servers.
2. **The engine works on it.** The engine is written in Blood and runs as WebAssembly in a separate worker. If it fails or runs out of memory, only that worker stops. The original file is never changed.
3. **The result is checked.** The page reads the new PDF back and compares it with the original, then draws sampled pages of both with PDF.js and compares them. Images made from pages are opened again and compared with the drawing.
4. **You download it.** If a check fails, there is no download, and the page says why. The result lists what was checked, and what was not.

What is kept, left out or refused is in [PDF support](pdf-support.md). Something did not work? [Tell us](https://github.com/felipebossolani/pagefang/issues/new/choose).
