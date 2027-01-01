// Photos as cameras and phones write them, with invented private data.
import { crc32, deflateSync } from "node:zlib";

const be16 = (n) => Buffer.from([n >> 8, n & 255]);
const segment = (marker, body) => Buffer.concat([Buffer.from([0xff, marker]), be16(body.length + 2), body]);

/** EXIF with an orientation, a camera and a place. */
export function exif(orientation, little = false) {
  const u16 = (n) => (little ? Buffer.from([n & 255, n >> 8]) : be16(n));
  const u32 = (n) => (little ? Buffer.concat([u16(n & 65535), u16(n >>> 16)]) : Buffer.concat([u16(n >>> 16), u16(n & 65535)]));
  const entry = (tag, type, count, value) => Buffer.concat([u16(tag), u16(type), u32(count), value]);
  const text = Buffer.from("SecretCam 9000\0SecretPlace -23.55,-46.63\0");
  return Buffer.concat([
    Buffer.from("Exif\0\0"), Buffer.from(little ? "II" : "MM"), u16(42), u32(8), u16(2),
    entry(0x010f, 2, text.length, u32(38)),
    entry(0x0112, 3, 1, Buffer.concat([u16(orientation), u16(0)])),
    u32(0), text,
  ]);
}

/** Adds what a phone adds: EXIF, a comment, a color profile, and a video after the picture. */
export function asPhone(jpeg, { orientation = 1, little = false, profile = null } = {}) {
  const parts = [jpeg.subarray(0, 2), segment(0xe1, exif(orientation, little)), segment(0xfe, Buffer.from("SecretComment"))];
  if (profile) parts.push(segment(0xe2, Buffer.concat([Buffer.from("ICC_PROFILE\0\x01\x01", "latin1"), profile])));
  return Buffer.concat([...parts, jpeg.subarray(2), Buffer.from("SecretVideo after the picture")]);
}

/** A working ICC profile with the wide colors of recent phones (Display P3 primaries) and gamma 2.2. */
export function wideProfile() {
  const fixed = (values) => {
    const out = Buffer.alloc(8 + values.length * 4);
    out.write("XYZ ", 0, "latin1");
    values.forEach((value, i) => out.writeInt32BE(Math.round(value * 65536), 8 + i * 4));
    return out;
  };
  const name = Buffer.from("Test wide\0");
  const desc = Buffer.alloc(12 + name.length + 78);
  desc.write("desc", 0, "latin1");
  desc.writeUInt32BE(name.length, 8);
  name.copy(desc, 12);
  const curve = Buffer.from([...Buffer.from("curv"), 0, 0, 0, 0, 0, 0, 0, 1, 2, 51, 0, 0]);
  const tags = [
    ["desc", desc], ["cprt", Buffer.from("text\0\0\0\0MIT\0")], ["wtpt", fixed([0.9642, 1, 0.8249])],
    ["rXYZ", fixed([0.5151, 0.2412, -0.0011])], ["gXYZ", fixed([0.292, 0.6922, 0.0419])], ["bXYZ", fixed([0.1571, 0.0666, 0.7841])],
    ["rTRC", curve], ["gTRC", curve], ["bTRC", curve],
  ].map(([tag, body]) => [tag, Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4)])]);
  const header = Buffer.alloc(132 + tags.length * 12);
  let at = header.length;
  header.writeUInt32BE(at + tags.reduce((sum, [, body]) => sum + body.length, 0), 0);
  header.writeUInt32BE(0x02100000, 8);
  header.write("mntrRGB XYZ ", 12, "latin1");
  header.set([7, 234, 0, 1, 0, 1], 24);
  header.write("acsp", 36, "latin1");
  fixed([0.9642, 1, 0.8249]).copy(header, 68, 8);
  header.writeUInt32BE(tags.length, 128);
  tags.forEach(([tag, body], i) => {
    header.write(tag, 132 + i * 12, "latin1");
    header.writeUInt32BE(at, 136 + i * 12);
    header.writeUInt32BE(body.length, 140 + i * 12);
    at += body.length;
  });
  return Buffer.concat([header, ...tags.map(([, body]) => body)]);
}

const chunk = (type, body) => {
  const data = Buffer.concat([Buffer.from(type, "latin1"), body]);
  const length = Buffer.alloc(4);
  const sum = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  sum.writeUInt32BE(crc32(data));
  return Buffer.concat([length, data, sum]);
};

/**
 * A PNG of any plain kind, with all five row filters in turn. `sample(x, y, c)` gives the raw values.
 * `kind`: 0 gray, 2 color, 3 palette, 4 gray with alpha, 6 color with alpha.
 */
export function png({ width, height, depth = 8, kind, sample, chunks = [], interlace = 0 }) {
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
  const stride = Math.ceil((width * channels * depth) / 8);
  const step = Math.max(1, (channels * depth) >> 3);
  const rows = [];
  let above = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(stride);
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < channels; c++) {
        const i = x * channels + c;
        const value = sample(x, y, c);
        if (depth === 16) row.writeUInt16BE(value, i * 2);
        else if (depth === 8) row[i] = value;
        else row[(i * depth) >> 3] |= value << (8 - depth - ((i * depth) % 8));
      }
    }
    const filter = y % 5;
    const packed = Buffer.from(row.map((value, i) => {
      const [left, up, corner] = [i >= step ? row[i - step] : 0, above[i], i >= step ? above[i - step] : 0];
      const guess = left + up - corner;
      const nearest = [left, up, corner].reduce((best, next) => (Math.abs(guess - next) < Math.abs(guess - best) ? next : best));
      return value - [0, left, up, (left + up) >> 1, nearest][filter];
    }));
    rows.push(Buffer.from([filter]), packed);
    above = row;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([depth, kind, 0, 0, interlace], 8);
  const data = deflateSync(Buffer.concat(rows));
  const half = data.length >> 1;
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", header), ...chunks.map(([type, body]) => chunk(type, Buffer.from(body))),
    chunk("IDAT", data.subarray(0, half)), chunk("IDAT", data.subarray(half)), chunk("IEND", Buffer.alloc(0)),
  ]);
}
