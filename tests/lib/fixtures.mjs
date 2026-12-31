// Generated fixtures with fictional content. Each entry says what must happen to it.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { Feature, Status } from "../../web/src/engine.js";
import { PdfBuilder, appendUpdate, latin1, photo, prng } from "./pdf-builder.mjs";
import { run, withTempDir, writeTemp } from "./tools.mjs";

const A4 = "/MediaBox [0 0 595 842]";
const FONT = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
const lines = (...rows) => `BT /F1 14 Tf 60 760 Td 20 TL ${rows.map((row) => `(${row}) Tj T*`).join(" ")} ET`;
const range = (n) => Array.from({ length: n }, (_, i) => i);

/** Builds a document from page descriptions; `extend` can add catalog entries. */
export function simple({ version, pages, extend = () => "", trailer = "" }) {
  const b = new PdfBuilder(version);
  const catalog = b.reserve();
  const tree = b.reserve();
  const font = b.add(FONT);
  const kids = pages.map((page) => {
    const num = b.reserve();
    const spec = page(b, num);
    const contents = b.stream("", spec.content, { deflate: spec.deflate ?? true });
    b.set(
      num,
      `<< /Type /Page /Parent ${tree} 0 R ${spec.box ?? A4} /Contents ${contents} 0 R ` +
        `/Resources << /Font << /F1 ${font} 0 R >> ${spec.resources ?? ""} >> ${spec.extra ?? ""} >>`,
    );
    return num;
  });
  b.set(tree, `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`);
  b.set(catalog, `<< /Type /Catalog /Pages ${tree} 0 R ${extend(b, kids, { catalog, tree, font })} >>`);
  return { bytes: b.build(catalog, trailer), catalog, kids, tree };
}

export const textPage = (i) => () => ({ content: lines(`Page ${i + 1} of a fictional report`, "Total: 1,234.56", "Caf\\351 \\(draft\\)") });
export const draw = (name, w = 480, h = 640) => `q ${w} 0 0 ${h} 57 100 cm /${name} Do Q`;

export function rawImage(b, width, height, channels, { seed, space, extra = "" } = {}) {
  const names = { 1: "/DeviceGray", 3: "/DeviceRGB", 4: "/DeviceCMYK" };
  return b.stream(
    `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8 /ColorSpace ${space ?? names[channels]} ${extra}`,
    photo(width, height, channels, seed),
    { deflate: true },
  );
}

/** Real JPEG bytes from a generated image. Ghostscript makes the gray one: Poppler's has three components. */
export async function jpeg(kind, width, height, seed) {
  const page = simple({
    pages: [
      (b) => ({
        box: `/MediaBox [0 0 ${width} ${height}]`,
        content: `q ${width} 0 0 ${height} 0 0 cm /Im Do Q`,
        resources: `/XObject << /Im ${rawImage(b, width, height, 3, { seed })} 0 R >>`,
      }),
    ],
  });
  return withTempDir(async (dir) => {
    const file = await writeTemp(dir, "source.pdf", page.bytes);
    const out = path.join(dir, "out");
    if (kind === "gray") {
      await run("gs", ["-q", "-dBATCH", "-dNOPAUSE", "-dSAFER", "-sDEVICE=jpeggray", "-dJPEGQ=95", "-r72", `-sOutputFile=${out}.jpg`, file]);
    } else {
      await run("pdftoppm", [kind === "cmyk" ? "-jpegcmyk" : "-jpeg", "-jpegopt", "quality=95", "-r", "72", "-singlefile", file, out]);
    }
    return readFile(`${out}.jpg`);
  });
}

export const jpegImage = (b, bytes, width, height, space, extra = "") =>
  b.stream(
    `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8 /ColorSpace ${space} /Filter /DCTDecode ${extra}`,
    bytes,
  );

/** One 300 dpi page as a scanner makes it: paper grain, a picture and small print, all in one JPEG. */
export async function grainyScan() {
  const [width, height] = [1240, 1754];
  const picture = photo(700, 500, 3, 1);
  const random = prng(1);
  const paper = Buffer.alloc(width * height * 3);
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const grain = (random() - 0.5) * 15;
      const inside = x >= 270 && x < 970 && y >= 150 && y < 650;
      for (let c = 0; c < 3; c++) {
        const level = inside ? picture[((y - 150) * 700 + x - 270) * 3 + c] : 238 - c * 4;
        paper[at++] = Math.max(0, Math.min(255, level + grain));
      }
    }
  }
  const text = range(34).map((i) => `BT /F1 9 Tf 60 ${500 - i * 13} Td (Clause ${i + 1}: small fictional print with made-up amounts like 1,234.56 and invented names only.) Tj ET`).join("\n");
  const flat = simple({ pages: [(b) => ({
    content: `q 595 0 0 842 0 0 cm /Im Do Q\n${text}`,
    resources: `/XObject << /Im ${b.stream(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8 /ColorSpace /DeviceRGB`, paper, { deflate: true })} 0 R >>`,
  })] });
  const scan = await withTempDir(async (dir) => {
    await run("pdftoppm", ["-jpeg", "-jpegopt", "quality=92", "-r", "300", "-singlefile", await writeTemp(dir, "flat.pdf", flat.bytes), path.join(dir, "scan")]);
    return readFile(path.join(dir, "scan.jpg"));
  });
  const frame = scan.indexOf(Buffer.from([0xff, 0xc0]));
  const image = (b) => jpegImage(b, scan, scan.readUInt16BE(frame + 7), scan.readUInt16BE(frame + 5), "/DeviceRGB");
  return simple({ pages: [(b) => ({ content: "q 595 0 0 842 0 0 cm /Im Do Q", resources: `/XObject << /Im ${image(b)} 0 R >>` })] }).bytes;
}

function outline(b, kids) {
  const top = b.reserve();
  const items = kids.map(() => b.reserve());
  items.forEach((num, i) => {
    const prev = i > 0 ? `/Prev ${items[i - 1]} 0 R` : "";
    const next = i + 1 < items.length ? `/Next ${items[i + 1]} 0 R` : "";
    b.set(num, `<< /Title (Chapter ${i + 1}) /Parent ${top} 0 R /Dest [${kids[i]} 0 R /Fit] ${prev} ${next} >>`);
  });
  b.set(top, `<< /Type /Outlines /First ${items[0]} 0 R /Last ${items.at(-1)} 0 R /Count ${items.length} >>`);
  return `/Outlines ${top} 0 R /PageMode /UseOutlines`;
}

const xmp = (extra = "") =>
  `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${extra}</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

/** A document that uses most catalog features at once. */
function everything() {
  return simple({
    trailer: "/ID [<00112233445566778899AABBCCDDEEFF> <00112233445566778899AABBCCDDEEFF>]",
    pages: range(4).map(textPage),
    extend: (b, kids) => {
      const field = b.add(
        `<< /FT /Tx /T (full_name) /V (Ana Exemplo) /DA (/F1 12 Tf 0 g) /Type /Annot /Subtype /Widget /Rect [60 500 300 520] /P ${kids[0]} 0 R /F 4 >>`,
      );
      const file = b.stream("/Type /EmbeddedFile /Subtype /text#2Fplain", "attached notes\n");
      const spec = b.add(`<< /Type /Filespec /F (notes.txt) /UF (notes.txt) /EF << /F ${file} 0 R >> >>`);
      const meta = b.stream("/Type /Metadata /Subtype /XML", xmp());
      const layer = b.add("<< /Type /OCG /Name (Watermark) >>");
      const tags = b.reserve();
      const element = b.add(`<< /Type /StructElem /S /P /P ${tags} 0 R /Pg ${kids[0]} 0 R /K 0 >>`);
      b.set(tags, `<< /Type /StructTreeRoot /K ${element} 0 R >>`);
      return [
        outline(b, kids),
        `/AcroForm << /Fields [${field} 0 R] /DA (/F1 12 Tf 0 g) >>`,
        `/Names << /EmbeddedFiles << /Names [(notes.txt) ${spec} 0 R] >> /Dests << /Names [(intro) [${kids[1]} 0 R /Fit]] >> >>`,
        `/Metadata ${meta} 0 R /StructTreeRoot ${tags} 0 R /MarkInfo << /Marked true >> /Lang (en-US)`,
        `/OCProperties << /OCGs [${layer} 0 R] /D << /ON [${layer} 0 R] >> >>`,
        "/PageLabels << /Nums [0 << /S /r >> 2 << /S /D /St 1 >>] >> /ViewerPreferences << /DisplayDocTitle true >>",
      ].join(" ");
    },
  });
}

const ALL_FEATURES =
  Feature.FORMS | Feature.OUTLINES | Feature.NAMES | Feature.ATTACHMENTS | Feature.DESTS |
  Feature.TAGS | Feature.LAYERS | Feature.PAGE_LABELS | Feature.METADATA;

function inherited() {
  const b = new PdfBuilder("1.4");
  const [catalog, top, inner, p1, p2, p3] = range(6).map(() => b.reserve());
  const font = b.add(FONT);
  const content = b.stream("", lines("Inherited attributes"), { deflate: true });
  b.set(catalog, `<< /Type /Catalog /Pages ${top} 0 R >>`);
  b.set(top, `<< /Type /Pages /Count 3 /Kids [${inner} 0 R ${p3} 0 R] /MediaBox [0 0 420 595] /Rotate 90 /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
  b.set(inner, `<< /Type /Pages /Parent ${top} 0 R /Count 2 /Kids [${p1} 0 R ${p2} 0 R] /CropBox [20 20 400 570] >>`);
  b.set(p1, `<< /Type /Page /Parent ${inner} 0 R /Contents ${content} 0 R >>`);
  b.set(p2, `<< /Type /Page /Parent ${inner} 0 R /Contents ${content} 0 R /Rotate 0 >>`);
  b.set(p3, `<< /Type /Page /Parent ${top} 0 R /Contents [${content} 0 R ${content} 0 R] >>`);
  return b.build(catalog);
}

function signed() {
  return simple({
    pages: [textPage(0)],
    extend: (b, kids) => {
      const value = b.add("<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 840 960 240] /Contents <3082010A0282> >>");
      const field = b.add(`<< /FT /Sig /T (approval) /V ${value} 0 R /Type /Annot /Subtype /Widget /Rect [0 0 0 0] /P ${kids[0]} 0 R >>`);
      return `/AcroForm << /Fields [${field} 0 R] /SigFlags 3 >>`;
    },
  }).bytes;
}

async function viaQpdf(bytes, args) {
  return withTempDir(async (dir) => {
    const source = await writeTemp(dir, "in.pdf", bytes);
    const target = path.join(dir, "out.pdf");
    const { code, stderr } = await run("qpdf", [...args, source, target]);
    if (code !== 0) throw new Error(`qpdf ${args.join(" ")}: ${stderr}`);
    return readFile(target);
  });
}

function cyclicTree() {
  const b = new PdfBuilder();
  const catalog = b.reserve();
  const tree = b.reserve();
  b.set(catalog, `<< /Type /Catalog /Pages ${tree} 0 R >>`);
  b.set(tree, `<< /Type /Pages /Count 1 /Kids [${tree} 0 R] >>`);
  return b.build(catalog);
}

const deepArray = (depth) =>
  simple({ pages: [textPage(0)], extend: () => `/Deep ${"[".repeat(depth)}${"]".repeat(depth)}` }).bytes;

/** Returns [{ name, bytes, status, flags, pages }]. */
export async function makeFixtures() {
  const [rgb, gray, cmyk] = await Promise.all([jpeg("rgb", 900, 1200, 7), jpeg("gray", 600, 800, 8), jpeg("cmyk", 300, 400, 9)]);
  const full = everything();
  const text = simple({ version: "1.4", pages: range(3).map(textPage) });
  const bomb = deflateSync(Buffer.alloc(200 << 20), { level: 9 });
  const [objectStreams, linearized, ownerLocked, userLocked] = await Promise.all([
    viaQpdf(full.bytes, ["--object-streams=generate"]),
    viaQpdf(full.bytes, ["--linearize"]),
    viaQpdf(text.bytes, ["--encrypt", "", "owner", "256", "--"]),
    viaQpdf(text.bytes, ["--encrypt", "user", "owner", "256", "--"]),
  ]);

  const good = (name, bytes, pages, flags = 0) => ({ name, bytes, status: Status.OK, pages, flags });
  const bad = (name, bytes, status) => ({ name, bytes, status });

  return [
    good("text-only", text.bytes, 3),
    good("scan", simple({ pages: range(2).map(() => (b) => ({ content: draw("Im"), resources: `/XObject << /Im ${jpegImage(b, rgb, 900, 1200, "/DeviceRGB")} 0 R >>` })) }).bytes, 2),
    good("mixed", simple({ pages: [textPage(0), (b) => ({ content: `${lines("Photo page")} ${draw("Im", 200, 260)}`, resources: `/XObject << /Im ${rawImage(b, 400, 520, 3, { seed: 3 })} 0 R >>` })] }).bytes, 2),
    good("transparency", simple({ pages: [(b) => {
      const mask = rawImage(b, 200, 260, 1, { seed: 5 });
      return { content: `/G gs ${draw("Im", 300, 390)}`, resources: `/ExtGState << /G << /ca 0.5 /SMask /None >> >> /XObject << /Im ${rawImage(b, 200, 260, 3, { seed: 4, extra: `/SMask ${mask} 0 R` })} 0 R >>` };
    }] }).bytes, 1),
    good("grayscale", simple({ pages: [(b) => ({ content: draw("Im"), resources: `/XObject << /Im ${jpegImage(b, gray, 600, 800, "/DeviceGray")} 0 R >>` })] }).bytes, 1),
    good("cmyk", simple({ pages: [(b) => ({ content: draw("Im"), resources: `/XObject << /Im ${jpegImage(b, cmyk, 300, 400, "/DeviceCMYK")} 0 R >>` })] }).bytes, 1),
    good("rotated", simple({ pages: [0, 90, 180, 270].map((angle, i) => () => ({ ...textPage(i)(), extra: `/Rotate ${angle}` })) }).bytes, 4),
    good("inherited", inherited(), 3),
    good("shared-image", (() => {
      let shared;
      return simple({ pages: range(3).map((i) => (b) => {
        shared ??= rawImage(b, 300, 390, 3, { seed: 6 });
        return { content: draw("Im", 100 * (i + 1), 130 * (i + 1)), resources: `/XObject << /Im ${shared} 0 R >>` };
      }) }).bytes;
    })(), 3),
    good("nested-forms", simple({ pages: [(b) => {
      const image = rawImage(b, 200, 200, 3, { seed: 2 });
      const inner = b.stream(`/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources << /XObject << /Im ${image} 0 R >> >>`, "/Im Do");
      const outer = b.stream(`/Type /XObject /Subtype /Form /BBox [0 0 2 2] /Matrix [0.5 0 0 0.5 0 0] /Resources << /XObject << /In ${inner} 0 R >> >>`, "q 2 0 0 2 0 0 cm /In Do Q");
      return { content: "q 200 0 0 200 100 300 cm /Out Do Q", resources: `/XObject << /Out ${outer} 0 R >>` };
    }] }).bytes, 1),
    good("bookmarks", simple({ pages: range(3).map(textPage), extend: outline }).bytes, 3, Feature.OUTLINES),
    good("links", simple({ pages: [() => ({ ...textPage(0)(), extra: "/Annots [<< /Type /Annot /Subtype /Link /Rect [60 700 200 720] /Border [0 0 1] /A << /S /URI /URI (https://example.com/a\\(b\\)) >> >>]" }), textPage(1)] }).bytes, 2),
    good("everything", full.bytes, 4, ALL_FEATURES),
    good("object-streams", objectStreams, 4, ALL_FEATURES),
    good("linearized", linearized, 4, ALL_FEATURES),
    good("signed", signed(), 1, Feature.FORMS | Feature.SIGNATURE | Feature.SIGNATURE_FIELD),
    good("pdfa-marker", simple({ version: "1.4", pages: [textPage(0)], extend: (b) => `/Metadata ${b.stream("/Type /Metadata /Subtype /XML", xmp('<rdf:Description xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="1" pdfaid:conformance="B"/>'))} 0 R` }).bytes, 1, Feature.METADATA | Feature.PDFA),
    good("incremental-update", appendUpdate(text.bytes, text.catalog, [
      [text.catalog, `<< /Type /Catalog /Pages ${text.tree} 0 R /Lang (pt-BR) >>`],
      [900, "(sparse object number)"],
    ]), 3),
    good("odd-tokens", simple({ pages: [textPage(0)], extend: () => "/Odd#20Name#2F [(a\\)b\\\\c\\r\\n\\000\\377) <4> <> () -.5 +7 4. true false null 0 /A#23 // [] <<>>] /Missing 999 0 R /WrongGen 1 5 R" }).bytes, 1),
    good("junk-before-header", Buffer.concat([latin1("junk\n"), text.bytes]), 3),
    good("empty-file-id", simple({ pages: [textPage(0)], trailer: "/ID [<> <00112233445566778899AABBCCDDEEFF>]" }).bytes, 1),
    bad("encrypted-owner", ownerLocked, Status.ENCRYPTED),
    bad("encrypted-user", userLocked, Status.ENCRYPTED),
    bad("empty", Buffer.alloc(0), Status.NOT_PDF),
    bad("not-a-pdf", latin1("<!doctype html><p>This is not a PDF file at all.</p>"), Status.NOT_PDF),
    bad("truncated", full.bytes.subarray(0, full.bytes.length >> 1), Status.DAMAGED),
    bad("cyclic-page-tree", cyclicTree(), Status.DAMAGED),
    bad("deep-nesting", deepArray(5000), Status.LIMIT),
    bad("huge-xref", latin1("%PDF-1.7\nxref\n0 99999999999\n0000000000 65535 f \ntrailer\n<< /Size 99999999999 /Root 1 0 R >>\nstartxref\n9\n%%EOF\n"), Status.DAMAGED),
    // Copied as it is: the engine never needs to inflate a content stream to rewrite it.
    good("deflate-bomb", simple({ pages: [textPage(0)], extend: (b) => `/Bomb ${b.stream("/Filter /FlateDecode", bomb)} 0 R` }).bytes, 1),
  ];
}
