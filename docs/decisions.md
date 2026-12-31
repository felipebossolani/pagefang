# Decisions

Newest last. Each entry is reversible unless it says otherwise.

## 1. The `pdf` package is used as a dependency, not vendored

Its public API (`parse_doc`, `get_obj`, `resolve_obj`, `ObjArena`) is enough to walk and rewrite a
whole document. The only thing it does not expose is the trailer dictionary, which we need for `/ID`.
The parser keeps every trailer in the public arena and loads the current one first, so the writer
finds `/ID` there. This relies on load order in version 0.0.28, which is pinned. If a later version
changes it, the round-trip test fails, and vendoring is the clean alternative.

## 2. Own writer, whole object graph

`pdf.Writer` keeps only `/Type` and `/Pages` in the catalog. Our writer starts at the trailer's Root
and Info, numbers every reachable object, and writes them all back. Objects nothing points to are
dropped. References to missing objects become `null`, which is what they already mean.

## 3. The output keeps the layout family of the source

Files with an xref stream get object streams and an xref stream. Files with a classic table keep a
classic table. This way a PDF 1.4 file does not silently need a 1.5 reader, and PDF/A-1, which
forbids object streams, is not broken by the layout. Shrink may choose the compact layout for size.

## 4. The engine proves its own output

After writing, the engine parses the new file and walks both documents in lockstep. Every value,
key, stream byte and shared reference must match, or the job fails with a verification error and no
file is produced. qpdf and Poppler repeat the check from the outside in the tests.

## 5. No repair of damaged files in v0

The parser is strict about xref tables and stream lengths. A damaged file is refused with a clear
reason instead of being guessed at. A wrong guess could corrupt a document.

## 6. Bytes cross the WASM boundary in 1 MiB chunks

The engine session owns its input and output. JavaScript copies through one small scratch buffer, so
neither side needs a second full-size copy.

## 7. Shrink is a plan, and the check allows only what the plan lists

Each stream gets one edit: keep, recompress, deflate, new image, or "same as object N". The writer
applies the plan. The lockstep check then accepts exactly those edits. A recompressed stream must
inflate to the same bytes, and a merged object must have the same content as the one that replaced it.

## 8. Only data objects are merged

Streams, fonts, font descriptors, encodings, graphics states and color spaces can be shared. Pages,
annotations, form fields, tags, metadata and attachments never are, even when identical, because
their identity matters.

## 9. When an image is left alone

Its size on the page must be known from every place that uses it. If a pattern, an annotation, a Type 3
font or an unreadable content stream also uses it, it stays as it is. Lossless images become JPEG only
if they look like photos (fewer than half of the neighboring pixels are equal) and at most 1 pixel in
200 moves by more than 40 levels. A JPEG re-encoded at the same size must save 25%, not 5%, because
it loses quality without losing pixels.

## 10. PDF/A keeps its layout

Shrink uses object streams, except when a PDF/A file has a classic table, because PDF/A-1 forbids them.

## 11. Visual check in the browser

First, last and most changed pages are drawn by PDF.js at 72 dpi, before and after. Levels go from 0
to 255. "Block" is the largest shift in the average color of any 8 x 8 block.

| Strength | Mean | Block | Any pixel |
|---|---|---|---|
| Nibble | 2 | 2 | 2 |
| Bite | 4 | 16 | not limited |
| Drain | 5 | 20 | not limited |

Nibble measured exactly 0 on every fixture. The 2 levels are for browsers that add noise to canvas
reads. A coarse printed halftone fails Drain, because its dots really disappear at 100 dpi. The page
then refuses the file and suggests a gentler strength.

## 12. One worker per job

A worker is created for each job and terminated at the end, on cancel, on a crash, or after 120
seconds without progress. WASM memory never shrinks, so this is also how it is given back.

## 13. Test browsers live in `.toolchain/browsers`

Installing Playwright browsers can remove older ones from the shared cache, which other projects use.

## 14. The name is the interface

The stems of F and N in the wordmark run down into two fangs that bite the sheet holding the tool. The
sheet stays paper in both themes. Blood red marks the main action, the bite and the drained megabytes.
Drops fall only when an image really got smaller, and the page stack thins by the same share.

## 15. One static page per language

`tools/build-web.mjs` fills `web/index.html` with each translation and writes `/`, `/pt-br/` and `/es/`.
The text is there before any script runs. Icons and share cards are drawn by `tools/build-images.mjs`
and committed, so the build does not need a browser.
