# PageFang and Ghostscript, measured on the same files

**Short answer:** on scans and photos, Ghostscript made files about 22% smaller than PageFang's default strength. PageFang stayed closer to the original. Ghostscript is a program you install and run from a terminal. PageFang opens in the browser.

Ghostscript is free, has been around for decades and is used inside many PDF tools. We compared its **/ebook** setting, which aims at about 150 dpi, with two strengths of PageFang: Bite, also about 150 dpi, and Drain, about 100 dpi.

## File size, in MB

| File | Before | Bite | Drain | Ghostscript |
|---|---|---|---|---|
| Scanned contract, 6 pages | 12.82 | 2.04 | 0.74 | 1.57 |
| Illustrated guide, 8 pages | 14.72 | 1.44 | 0.53 | 1.12 |
| Text only, 200 pages | 0.07 | 0.04 | 0.04 | 0.10 |
| Uncompressed pictures, 3 pages | 22.83 | 0.16 | 0.03 | 1.81 |

Drain is smaller in all four because it keeps less detail. That is not a better method.

## Visual difference

The mean change per color, from 0 to 255, on the page that changed most. Lower is closer to the original.

| File | Bite | Drain | Ghostscript |
|---|---|---|---|
| Scanned contract | 4.31 | 6.27 | 6.82 |
| Illustrated guide | 3.58 | 3.52 | 4.55 |
| Text only | 0.00 | 0.00 | 0.00 |
| Uncompressed pictures | 0.98 | 1.16 | 1.16 |

## Time, in seconds

| File | Bite | Drain | Ghostscript |
|---|---|---|---|
| Scanned contract | 1.40 | 1.04 | 0.77 |
| Illustrated guide | 1.46 | 0.86 | 0.93 |
| Text only | 0.02 | 0.05 | 0.47 |
| Uncompressed pictures | 1.54 | 1.00 | 1.68 |

These times are for the PageFang engine alone. In the browser, comparing the pages before the download takes longer and is not counted here.

## When to choose each one

- **Ghostscript:** many files at once, scripts, CMYK images for print, or the smallest scan at 150 dpi.
- **PageFang:** one file now, nothing to install, and a before and after to judge with your own eyes.

## How we measured

Linux, Ryzen 5 5600G, median of three runs, with documents we generated ourselves. Four files are a small sample, and yours will give other numbers. The script and the method are in the [repository](https://github.com/felipebossolani/pagefang/blob/main/docs/benchmarks.md), so you can repeat it. We did not measure other PDF sites, so we claim nothing about them.
