# Changelog

PageFang follows [Semantic Versioning](https://semver.org). While the version starts with 0, anything can still change.

## 0.5.0 (2027-01-01)

- PDF pages become JPG or PNG images. Choose the pages, and a resolution for screens or for printing. Each image is opened again and compared with the page before you can download it.
- On a phone, the images can be shared straight to another app.
- A way to report a problem or suggest something, through public GitHub issues. Nothing is sent by itself, and nothing about your document is filled in.

## 0.4.1 (2027-01-01)

- Firefox: after reloading the page, Split shows the field that belongs to the chosen option.

## 0.4.0 (2027-01-01)

- Opens PDFs that need no password but have restrictions, such as no editing. It warns first, because the new file will not have those restrictions. PDFs that ask for a password are still refused.

## 0.3.0 (2027-01-01)

- Shrink can fit a limit: type the largest size allowed and it uses the gentlest strength that gets there. If the pages would become hard to read, it says so and stops before that.
- Split can make parts up to a size, such as 5 MB each.
- Photos become a PDF. Each JPG or PNG is a page, in full quality, without the place, date and camera stored in it. Photos and PDFs can also be merged together.
- Merge and split keep bookmarks, title and author.
- After creating a PDF, one button takes it to Shrink.
- New section on what PageFang does not do, and why.

## 0.2.0 (2027-01-01)

- A page for each tool: compress, merge, split and organize, with steps and answers. The tool works right there.
- Three articles: how to tell if a site uploads your PDF, PageFang measured against Ghostscript, and what a PDF can lose.
- Updates no longer mix with files saved for offline use.
- Sitemap, crawler rules and structured data, so that search engines and AI assistants can find the pages.

## 0.1.4 (2027-01-01)

- What's new opens in a window on the same page, instead of a page of its own.
- The author section and the credit in the footer are gone from the page.

## 0.1.3 (2027-01-01)

First version without the beta label.

- New changelog page on the site, in English, Portuguese and Spanish.
- Shorter author section, with a link to the author's site, and a simpler footer.
- Built with Blood 0.0.30. The compiled engine is byte for byte the same as in 0.1.0-beta.2.

## 0.1.0-beta.2 (2027-01-01)

PDFang is now **PageFang**, at [pagefang.com](https://pagefang.com). The engine behaves exactly as before.

- New name, logo, share images and videos.
- Served by Cloudflare as static files. The old address on github.io stops working.
- The rule that blocks connections to other servers now also covers the workers that read the PDF.
- Downloaded files end in `-pagefang.pdf`.

## 0.1.0-beta.1 (2026-12-31)

First public beta.

- **Shrink** in three strengths, with a before and after view.
- **Merge** files in any order, with page ranges for each one.
- **Split** by ranges, every few pages, or one file per page in a ZIP.
- **Organize:** reorder, rotate and delete pages, with undo and redo.
- Every new file is read back and compared with the original before the download is offered.
- Works offline after the first visit. English, Portuguese and Spanish.

Known limits:

- Protected PDFs are not opened.
- Merge and split leave out bookmarks and fillable form fields. The page says so first.
- Not tested on a physical phone.
