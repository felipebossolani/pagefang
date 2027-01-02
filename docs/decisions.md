# Decisions

Newest last. Each entry is reversible unless it says otherwise.

## 1. The `pdf` package is used as a dependency, not vendored

Its public API (`parse_doc`, `get_obj`, `resolve_obj`, `ObjArena`) is enough to walk and rewrite a
whole document. The only thing it does not expose is the trailer dictionary, which we need for `/ID`.
The parser keeps every trailer in the public arena and loads the current one first, so the writer
finds `/ID` there. This relies on load order in version 0.0.30, which is pinned. If a later version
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

First, last and most changed pages are drawn by PDF.js at 144 dpi, before and after. Levels go from 0
to 255. "Smooth" is the average change after a 3 x 3 blur, which hides scanner grain. "Block" is the
largest shift in the average color of any 8 x 8 block after that blur.

| Strength | Any pixel | Mean | Smooth | Block |
|---|---|---|---|---|
| Nibble | 2 | 2 | 2 | 2 |
| Bite | not limited | 5 | 2.5 | 20 |
| Drain | not limited | 8.5 | 4.2 | 30 |

Nibble measured exactly 0 on every fixture. The 2 levels are for browsers that add noise to canvas
reads. The first version compared at 72 dpi without the blur. It refused good Drain copies of grainy
scans (mean 5.3, limit 5), while one erased letter moved its numbers no more than a good copy did.

Highest values for good copies, in Chromium and Firefox, over the fixtures and a grainy scan with small print:
Bite 2.9 mean, 1.5 smooth, 14.3 block; Drain 8.1 mean, 3.9 smooth, 27.4 block. Deliberate damage to
the Drain copy is refused every time: one erased letter (block 33), a lost word or line, a spot of
ink, a lost JPEG block, a shift of one pixel, 5 levels darker, swapped colors and half the resolution.
A page with much denser print than the test scan can still be refused by Drain. That is the safe side.
A coarse printed halftone also fails Drain, because its dots really disappear at 100 dpi. The page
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

## 16. One engine operation for merge, split and organize

All three pick pages, in an order, from one or more sources. Organize keeps the catalog and rewrites only
the page tree, `/Rotate` and page labels. Merge and split write a new catalog and carry only the pages.
The engine then reads the output back and compares every page, and the kept catalog, with its source.

## 17. A deleted page leaves nothing behind

Its content, annotations, form fields and their values are not written, and references to it become null.
Accessibility tags can repeat the text of a page, so they are dropped when a page is deleted, and the page
says so. Bookmark titles stay, because they are visible and the user can judge them.

## 18. What decides how a page looks but lives outside it

Layer settings and the output color profile are in the catalog. Found with the public corpus: 40 files
changed color when split. Split now carries both. Merge carries the layers of one file and refuses two
files with layers, because joining them could show hidden content. It leaves out the color profile, which
is only right for the file it came from, and says so before starting.

## 19. Announced losses are enforced

The features found in the sources are compared with those found in the output. If anything is missing that
the page did not announce, the file is not offered.

## 20. ZIP files are stored, not compressed

PDFs are already compressed. The writer is 60 lines, has no dependency, and refuses archives over 4 GB.

## 21. The share card is drawn from two numbers

The card is a canvas made from the size before and after. The code that draws it never receives the file,
its name or its pages. Posting on X is a plain link that opens only when clicked, with the same numbers.

## 22. Large files get a warning, not a block

Above 300 MB on a computer, or 50 MB on a device with a touch screen, the page warns before starting.
The numbers behind it are in [benchmarks.md](benchmarks.md). Blocking would be a guess about memory that
the browser does not let us see, and a failure stops only the worker.

## 23. Fuzzing edits files instead of inventing them

`npm run test:fuzz` damages the generated fixtures with small edits, mostly of the same length, so the
files stay readable enough to reach deep code. It runs all tools, limits time and memory, and has qpdf
judge one accepted output in twenty. An output that fails the engine's own verification counts as a bug.
Every case is one number, so `--only=<number>` repeats it. CI uses a new seed on each run.

## 24. One version number, in package.json

The build writes it in the footer, on the button that opens the changelog. Each release has a `v` tag and an entry in
CHANGELOG.md. Betas were published as GitHub pre-releases. The owner ended the beta by going from 0.1.0-beta.2 to 0.1.3. Every push to main still goes live, so the version
names the last release, not each deploy.

## 25. PDFang became PageFang, on its own domain

A PDF app called PDFGANG is one letter away from the old name. The fangs stay on the F and the N, and a small
"PDF" beside the name says what it is for. Older entries here and in the changelog keep the name of their time.
The old address on github.io is not redirected, by the owner's choice: the project was one day old. GitHub
redirects the old repository address for as long as no new repository takes that name.

## 26. Static files on Cloudflare Workers

Cloudflare recommends Workers static assets over Pages for new sites. No server code runs. CI publishes only
after every test passes, with a key that can deploy this one Worker and cannot touch the domain.
Cloudflare features that add scripts or make browsers send reports (email hiding, network error logging,
web analytics) are off. Web analytics was injected on the first day although the domain was not listed in it, so
a configuration rule now turns it off for every request. The policy had already blocked the script.

## 27. The policy is a header as well as a tag

A policy in a `<meta>` tag does not bind workers, and a worker is what reads the PDF. The build copies the
same policy into `_headers`, and the local server applies it, so the tests see what visitors get.
`tests/browser/policy.spec.mjs` tries to call another server from the page and from each worker, with a
control page that has no policy to prove the attempts work.

## 28. The changelog is Markdown, and the page shows it in a dialog

CHANGELOG.md is the English source, for GitHub and for the site. `changelog/` holds the translations. A test
fails when a language misses a release or an item, or when the newest entry is not the version in package.json.
The build puts the text of every language inside the page, so the dialog follows the language buttons and always
matches the styles it came with. Version 0.1.3 had separate pages: visitors with the previous offline copy got
the new page with the old styles.

## 29. Assets live in a folder named after their content

Scripts, styles, texts, fonts and the engine are published under `v/<hash>/`, and pages point there. An old
offline copy can no longer pair a new page with old styles, which happened in 0.1.3. The files never change, so
they are cached for a year. Only the current folder is published: a page left open across a release uses its
offline copy.

## 30. One page per tool and a few articles, not one page per search term

Each tool has one page per language, with the tool ready to use. Google treats many near-identical pages as spam.
Articles exist only for what we can show ourselves: a test, a measurement or a documented limit. Addresses, titles
and questions live in `i18n/`, article text in `articles/`, and the tests check that every language has all of them.
There is no llms.txt: Google says it ignores the file, and no other gain was found.

## 31. Visibility is measured without touching visitors

Search Console and Bing Webmaster Tools report searches with no script on the page. docs/visibility.md lists the
questions asked by hand each month.

## 32. A size limit never beats the visual check

"Fit a limit" tries Nibble, Bite and Drain in this order and stops at the first file under the limit. There is no
stronger setting, because anything beyond Drain failed the check on small print. When nothing fits, the page offers
the smallest copy that passed and says that it is over the limit. 1 MB counts as 1,000,000 bytes: a portal that
counts 1,048,576 accepts the file too. There is no list of portals, because their limits change with no notice.

## 33. Split by size builds the real files

Pages share fonts and images, so their sizes do not add up. The worker builds candidates, measures them and searches
for the most pages that fit. Each part is a verified file that was weighed, not an estimate.

## 34. A photo becomes a one-page PDF as soon as it is opened

Every other tool then works with it unchanged. The JPEG data is not decoded and encoded again, so nothing is lost.
Only the segments that make the picture are copied, which is safer than a list of private data to remove. The page
has the shape of the photo and fits on A4, because documents get printed. The engine has its own PNG reader of about
100 lines: the one in the `image` package links every image format and added 84 KB gzipped.

## 35. The browser is the second opinion on photos

The sampled photos are drawn by the browser and compared with their pages drawn by PDF.js. Limits, in levels from
0 to 255: mean 6, smooth 5, block 25. Highest values for good pages, in Chromium and Firefox: 1.7, 1.1 and 13.7.
A wrong turn or mirror is refused. Firefox can ignore color profiles when it draws a photo, so a page that differs
is compared once more without its profile.

## 36. Bookmarks are written again in merge and split

They are read into a flat list, filtered by the pages that stay, and written as one new tree. Then they are read
back from the output and compared one by one. Named destinations become explicit ones, because the name tables of
several files cannot be joined safely. Title and author come from the first file: a mix would describe no file.

## 37. What we do not do is on the home page

Each refusal comes with its reason. It is a section, not a page of its own, and tool pages leave it out.

## 38. Restricted files are opened, files with a password are not

Some PDFs open for anyone but ask programs not to edit, copy or print. Any reader can open them, and refusing them
helped nobody. The page tells that the new file will not have these limits, and goes on only after an explicit
choice. Nothing tries to guess a password.

The `pdf` package refuses `/Encrypt`, so the engine renames that key in memory, decrypts the object streams in
place, and writes the document again without protection. Then every tool works as before. AES and RC4 are written
in the engine, because the standard library has the hashes but not these ciphers. This added 29 KB gzipped.

The page compares the result with the protected original, which PDF.js decrypts with its own code. A mistake in
ours would show as a different page.

## 39. PDF.js draws the images made from pages

The engine has no renderer, so here PDF.js makes the result, not only the preview. The page says so, and says that
the drawing was not compared with another reader. What is checked is the saved image, against the drawing.

JPEG quality is 0.92. Chromium stores color at half the resolution below quality 1, and small colored text moved up
to 39 levels in a block. The limit is 12, so such a page is saved again at quality 1, where the worst was 0.7.
WebKit blurs color at every quality (worst block 36), so there the page is saved as PNG and the result says so.
Scans stay at 0.92 (worst block 7.4). PNG must match exactly, with the usual 2 levels for noisy canvas reads.

## 40. Feedback goes to GitHub issues

A form of our own would need a server, and a page that promises to send nothing should not send messages. The site
explains that issues are public, shows what the link fills in (version, language, tool and error code) and never
includes a file name or size. The forms are in the three languages, because the person arrives from any of them.

## 41. No standing key for Cloudflare maintenance

The plan was a second key for the domain settings. The domain is already set up, and publishing uses its own key,
which can only deploy the `pagefang` Worker. A maintenance key would sit unused, as one more secret to keep and
renew. So there is none, and the broad connection used for the move is blocked in the maintainer's local settings
for this project.

If the DNS or the domain rules must change, create a token limited to the `pagefang.com` zone, with only the
permissions that change needs and an expiry of a few days. Delete it after use.
