// A minimal ZIP writer. PDFs are already compressed, so entries are stored as they are.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// The format's 32-bit offsets and 16-bit counts. Larger archives need ZIP64, which some systems cannot open.
const MAX_BYTES = 0xffffffff;
const MAX_FILES = 0xffff;
const UTF8_NAMES = 0x0800;
// 1 January 1980, the first date the format can hold. The real time would only add noise.
const DATE = 0x0021;

/** `files` is a list of { name, bytes, crc }, where `bytes` is an array of bytes or a Blob. */
export function zip(files) {
  const parts = [];
  const directory = [];
  let at = 0;
  for (const { name, bytes, crc } of files) {
    const label = new TextEncoder().encode(name);
    const length = bytes.size ?? bytes.length;
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true);
    common.setUint16(2, UTF8_NAMES, true);
    common.setUint16(8, DATE, true);
    common.setUint32(10, crc, true);
    common.setUint32(14, length, true);
    common.setUint32(18, length, true);
    common.setUint16(22, label.length, true);
    const entry = new DataView(new ArrayBuffer(20));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, at, true);
    parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), common.buffer, label, bytes);
    directory.push(entry.buffer.slice(0, 6), common.buffer, tail.buffer.slice(0, 14), label);
    at += 30 + label.length + length;
  }
  const size = directory.reduce((sum, part) => sum + part.byteLength, 0);
  if (files.length > MAX_FILES || at + size > MAX_BYTES) throw new RangeError("too large for a ZIP file");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...directory, end.buffer], { type: "application/zip" });
}
