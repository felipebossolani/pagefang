# Benchmarks

Measured on Linux x86-64 with Blood 0.0.29. All documents are generated, so anyone can repeat this.

## Shrink and Ghostscript /ebook

`node tools/bench-ghostscript.mjs file.pdf...` runs both on the same files. Sizes are in MB. The difference
is the mean change per color channel, from 0 to 255, on the page that changed most, against the original
drawn by Poppler at 100 dpi. Lower is closer to the original. Text was identical in every case.

| File | Before | PageFang Bite | PageFang Drain | Ghostscript /ebook |
|---|---:|---:|---:|---:|
| Scanned contract with grain, 6 pages | 12.82 | 2.04 | 0.74 | **1.57** |
| Illustrated guide, 8 pages | 14.72 | 1.44 | 0.53 | **1.12** |
| Text only, 200 pages | 0.07 | **0.04** | 0.04 | 0.10 |
| Uncompressed pictures, 3 pages | 22.83 | **0.16** | 0.03 | 1.81 |

| Largest page difference | PageFang Bite | PageFang Drain | Ghostscript /ebook |
|---|---:|---:|---:|
| Scanned contract with grain | 4.31 | 6.27 | 6.82 |
| Illustrated guide | 3.58 | 3.52 | 4.55 |
| Text only | 0.00 | 0.00 | 0.00 |
| Uncompressed pictures | 0.98 | 1.16 | 1.16 |

How to read it:

- **Ghostscript makes smaller files than Bite on scans and photos**, about 22% smaller here. Bite, the
  default, stays closer to the original. Both aim at about 150 dpi, with different JPEG quality.
- Drain is smaller than Ghostscript on all four files, at about 100 dpi instead of 150. That is less
  detail, not a better method.
- Ghostscript made the text-only file larger. PageFang never offers a larger file.
- Ghostscript rebuilds the document and handles many cases PageFang leaves alone, such as CMYK images.
- Four generated files are a small sample. Real documents will differ.

Stirling PDF and BentoPDF were not measured, so nothing is claimed about them.

## Time

Seconds, median of 3 runs, engine alone in Node 22 against the native Ghostscript, on a Ryzen 5 5600G that
was also doing other work. Checking the pages in the browser takes more time and is not included.

| File | PageFang Bite | PageFang Drain | Ghostscript /ebook |
|---|---:|---:|---:|
| Scanned contract with grain | 1.40 | 1.04 | **0.77** |
| Illustrated guide | 1.46 | 0.86 | 0.93 |
| Text only, 200 pages | **0.02** | 0.05 | 0.47 |
| Uncompressed pictures | 1.54 | 1.00 | 1.68 |

On the scan, Bite takes almost twice as long as Ghostscript.

## Memory and large files

Peak memory of the whole browser, in headless Chromium, minus the 480 MB it uses with the page idle.
Pages are 300 dpi color scans of about 2 MB each.

| Document | Tool | Extra memory |
|---|---|---:|
| 50 MB, 25 pages | Shrink | 0.4 GB |
| 100 MB, 50 pages | Shrink | 0.4 GB |
| 150 MB, 75 pages | Shrink | 0.5 GB |
| 50 MB, 25 pages | Organize | 0.7 GB |
| 68 MB, two files | Merge | 0.7 GB |
| 173 MB, two files | Merge | 1.5 GB |
| 332 MB, two files | Merge | 2.5 GB |

The page warns above **300 MB** on a computer, the largest size measured, and above **50 MB** on a device
with a touch screen. **The phone value is a cautious choice, not a measurement:** no physical phone was
tested. Nothing is blocked, and running out of memory stops only the worker.

## Size

| | Measured | Budget |
|---|---:|---:|
| Engine, gzipped | 282 KB | 400 KB |
| First load with the engine, gzipped, without PDF.js | 424 KB | 600 KB |
