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
