# What a PDF can lose when you compress, merge or split it

**Short answer:** compressing should keep everything except some image detail and any digital signature. Merging and splitting usually lose more, because attachments, form fields and accessibility tags belong to the whole file, not to a page.

## What each PageFang tool keeps

| | Compress | Organize | Split | Merge |
|---|---|---|---|---|
| Text, drawings, page size | yes | yes | yes | yes |
| Image detail | reduced | yes | yes | yes |
| Digital signature | no | no | no | no |
| Bookmarks | yes | yes | those of its pages | yes, except to pages left out |
| Attachments | yes | yes | no | no |
| Title and author | yes | yes | yes | from the first file |
| Fillable forms | yes | yes, except on deleted pages | no | no |
| Accessibility tags | yes | yes, unless you delete a page | no | no |

With the Nibble strength, image detail is kept too. Before merging or splitting, the page lists what your file has and will lose. Other tools make other choices, so check before trusting them with the only copy.

## Digital signatures

A digital signature covers the exact bytes of the file. Any change makes it invalid, even one you cannot see. This is how signatures work, not a flaw of a tool.

If you need the signature, keep the original. If nobody has signed yet, compress first and sign afterwards.

## Forms

A form field has two parts: what you see on the page, and the field that can be filled in, which belongs to the document. When pages move to another file, the look can go along while the field stays behind. Fill in the form before you merge.

## Images

Compressing a scan means storing fewer dots. At 150 dpi, text on a scan still reads well on screen and in everyday printing. At 100 dpi, photos look softer and small print suffers. Detail that is gone does not come back, so do not compress your only copy.

## A safe order

1. Keep the original somewhere safe.
2. Fill in the forms.
3. Merge, split or organize.
4. Compress.
5. Sign last.
