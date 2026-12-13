/**
 * 画像の寸法検査とメタデータ除去。
 * 画像デコーダ（sharp 等）を積まずに、ヘッダ解析だけで寸法を求め、
 * EXIF/GPS・XMP・テキストチャンクをバイト列レベルで取り除く。
 */

export const MAX_IMAGE_PIXELS = 30_000_000;
export const MAX_IMAGE_SIDE = 10000;

export type ImageInfo = { type: string; width: number; height: number };

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function typeSize(t: number): number {
  switch (t) {
    case 1:
    case 2:
    case 6:
    case 7:
      return 1;
    case 3:
    case 8:
      return 2;
    case 4:
    case 9:
    case 11:
      return 4;
    case 5:
    case 10:
    case 12:
      return 8;
    default:
      return 0;
  }
}

function jpegSize(buf: Buffer): { width: number; height: number } | null {
  let i = 2;
  while (i + 3 < buf.length) {
    if (buf[i] !== 0xff) return null;
    let j = i;
    while (j < buf.length && buf[j] === 0xff) j++;
    const m = buf[j];
    if (m === undefined) return null;
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i = j + 1;
      continue;
    }
    if (m === 0xd9 || m === 0xda) return null;
    if (j + 3 > buf.length) return null;
    const len = buf.readUInt16BE(j + 1);
    if (len < 2) return null;
    const isSOF = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
    if (isSOF) {
      if (j + 8 > buf.length) return null;
      return { height: buf.readUInt16BE(j + 4), width: buf.readUInt16BE(j + 6) };
    }
    i = j + 1 + len;
  }
  return null;
}

function webpSize(buf: Buffer): { width: number; height: number } | null {
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X" && buf.length >= 30) {
    return {
      width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
      height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)),
    };
  }
  if (chunk === "VP8 " && buf.length >= 30) {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    if (buf[20] !== 0x2f) return null;
    const b = buf.readUInt32LE(21);
    return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
  }
  return null;
}

export function inspectImage(buf: Buffer): ImageInfo | null {
  if (buf.length >= 24 && buf.subarray(0, 8).equals(PNG_SIG)) {
    if (buf.toString("ascii", 12, 16) !== "IHDR") return null;
    return { type: "image/png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    const d = jpegSize(buf);
    return d ? { type: "image/jpeg", ...d } : null;
  }
  if (buf.length >= 10 && buf.toString("ascii", 0, 3) === "GIF") {
    return { type: "image/gif", width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  if (
    buf.length >= 30 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    const d = webpSize(buf);
    return d ? { type: "image/webp", ...d } : null;
  }
  return null;
}

/** Exif APP1 の中の GPS IFD をゼロ埋めし、IFD0 の GPS ポインタを無効化する。 */
function sanitizeExifSegment(seg: Buffer): Buffer {
  const out = Buffer.from(seg);
  const p = 4; // FF E1 lenHi lenLo の後ろがペイロード
  if (out.length < p + 6 + 8) return out;
  if (out.toString("ascii", p, p + 4) !== "Exif") return out;
  const tiff = p + 6;
  const le = out[tiff] === 0x49 && out[tiff + 1] === 0x49;
  const be = out[tiff] === 0x4d && out[tiff + 1] === 0x4d;
  if (!le && !be) return out;
  const u16 = (o: number) => (le ? out.readUInt16LE(o) : out.readUInt16BE(o));
  const u32 = (o: number) => (le ? out.readUInt32LE(o) : out.readUInt32BE(o));
  const ifd0 = tiff + u32(tiff + 4);
  if (ifd0 + 2 > out.length) return out;
  const n = u16(ifd0);
  for (let k = 0; k < n; k++) {
    const e = ifd0 + 2 + k * 12;
    if (e + 12 > out.length) break;
    if (u16(e) !== 0x8825) continue;
    const gps = tiff + u32(e + 8);
    if (gps + 2 <= out.length) {
      const gn = u16(gps);
      for (let g = 0; g < gn; g++) {
        const ge = gps + 2 + g * 12;
        if (ge + 12 > out.length) break;
        const cnt = u32(ge + 4);
        const size = typeSize(u16(ge + 2));
        if (size > 0 && cnt * size > 4) {
          const dataOff = tiff + u32(ge + 8);
          const bytes = Math.min(cnt * size, out.length - dataOff);
          if (dataOff > 0 && bytes > 0) out.fill(0, dataOff, dataOff + bytes);
        }
        out.fill(0, ge, ge + 12);
      }
      out.fill(0, gps, Math.min(gps + 2, out.length));
    }
    out.fill(0, e, e + 12);
  }
  return out;
}

function stripJpeg(buf: Buffer): Buffer {
  const out: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 3 < buf.length) {
    if (buf[i] !== 0xff) {
      out.push(buf.subarray(i));
      break;
    }
    let j = i;
    while (j < buf.length && buf[j] === 0xff) j++;
    const m = buf[j];
    if (m === undefined) {
      out.push(buf.subarray(i));
      break;
    }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      out.push(buf.subarray(i, j + 1));
      i = j + 1;
      continue;
    }
    if (m === 0xd9 || m === 0xda) {
      out.push(buf.subarray(i));
      break;
    }
    if (j + 3 > buf.length) {
      out.push(buf.subarray(i));
      break;
    }
    const len = buf.readUInt16BE(j + 1);
    const end = j + 1 + len;
    if (len < 2 || end > buf.length) {
      out.push(buf.subarray(i));
      break;
    }
    const payload = j + 2;
    if (m === 0xe1) {
      const isExif = buf.toString("ascii", payload, payload + 4) === "Exif";
      const isXmp =
        buf.toString("ascii", payload, Math.min(payload + 29, buf.length)) ===
        "http://ns.adobe.com/xap/1.0/";
      if (isExif) out.push(sanitizeExifSegment(buf.subarray(i, end)));
      else if (!isXmp) out.push(buf.subarray(i, end));
    } else if (m === 0xed || m === 0xfe) {
      // APP13 (IPTC/Photoshop IRB) と COM は位置情報や作成者情報を含み得るため落とす
    } else {
      out.push(buf.subarray(i, end));
    }
    i = end;
  }
  if (i < buf.length && out.length === 1) out.push(buf.subarray(i));
  return Buffer.concat(out);
}

function stripPng(buf: Buffer): Buffer {
  if (buf.length < 8) return buf;
  const drop = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);
  const parts: Buffer[] = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const end = i + 12 + len;
    if (end > buf.length) {
      parts.push(buf.subarray(i));
      i = buf.length;
      break;
    }
    const name = buf.toString("ascii", i + 4, i + 8);
    if (!drop.has(name)) parts.push(buf.subarray(i, end));
    i = end;
    if (name === "IEND") break;
  }
  if (i < buf.length) parts.push(buf.subarray(i));
  return Buffer.concat(parts);
}

function stripGif(buf: Buffer): Buffer {
  if (buf.length < 13) return buf;
  let start = 13;
  if (buf[10] & 0x80) start += 3 * (1 << ((buf[10] & 0x07) + 1));
  if (start > buf.length) return buf;
  const parts: Buffer[] = [buf.subarray(0, start)];
  let i = start;
  while (i < buf.length) {
    const b = buf[i];
    if (b === 0x3b) {
      parts.push(buf.subarray(i));
      break;
    }
    if (b === 0x21 && i + 2 <= buf.length) {
      const label = buf[i + 1];
      let j = i + 2;
      while (j < buf.length) {
        const sz = buf[j];
        j += 1 + sz;
        if (sz === 0) break;
      }
      if (j > buf.length) {
        parts.push(buf.subarray(i));
        break;
      }
      const isComment = label === 0xfe;
      const id = label === 0xff && j >= i + 13 ? buf.toString("ascii", i + 2, i + 13) : "";
      const isXmp = id.startsWith("XMP Data");
      if (!isComment && !isXmp) parts.push(buf.subarray(i, j));
      i = j;
      continue;
    }
    parts.push(buf.subarray(i));
    break;
  }
  return Buffer.concat(parts);
}

function stripWebp(buf: Buffer): Buffer {
  if (buf.length < 12) return buf;
  const parts: Buffer[] = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const name = buf.toString("ascii", i, i + 4);
    const len = buf.readUInt32LE(i + 4);
    const end = i + 8 + len + (len & 1);
    if (end > buf.length) {
      parts.push(buf.subarray(i));
      i = buf.length;
      break;
    }
    if (name !== "EXIF" && name !== "XMP ") parts.push(buf.subarray(i, end));
    i = end;
  }
  if (i < buf.length) parts.push(buf.subarray(i));
  let body = Buffer.concat(parts);
  if (body.length >= 9 && body.toString("ascii", 0, 4) === "VP8X") {
    body = Buffer.from(body);
    body[8] &= ~(0x08 | 0x04);
  }
  const head = Buffer.alloc(12);
  buf.copy(head, 0, 0, 12);
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

export function stripImageMetadata(buf: Buffer, type: string): Buffer {
  try {
    if (type === "image/png") return stripPng(buf);
    if (type === "image/jpeg") return stripJpeg(buf);
    if (type === "image/gif") return stripGif(buf);
    if (type === "image/webp") return stripWebp(buf);
  } catch {
    return buf;
  }
  return buf;
}
