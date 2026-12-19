/**
 * 動画ファイルの寸法検査とメタデータ除去。
 *
 * 目的:
 *  - moov/tkhd に巨大な width/height を書いた「デコード爆弾」動画を弾く
 *  - MP4/MOV の udta/meta（©xyz の GPS、端末名など）を保存前に落とす
 *
 * ffprobe は導入していないため、コンテナを自前で走査する。
 * 解析できない場合は null を返し、呼び出し側は「寸法不明＝拒否しない」扱いにする
 * （ブラウザも寸法が読めない動画は描画できないため）。
 */

export const MAX_VIDEO_SIDE = 8192;

export type VideoInfo = {
  width: number;
  height: number;
  durationSeconds: number | null;
};

type Box = { type: string; start: number; header: number; size: number };

const MP4_CONTAINERS = new Set([
  "moov",
  "trak",
  "mdia",
  "minf",
  "stbl",
  "edts",
  "dinf",
  "mvex",
  "moof",
  "traf",
  "ilst",
]);

const XMP_UUID = "BE7ACFCB97A942E89C71999491E3AFAC";

function parseBoxes(buf: Buffer, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  let p = start;
  while (p + 8 <= end) {
    let size = buf.readUInt32BE(p);
    const type = buf.toString("latin1", p + 4, p + 8);
    let header = 8;
    if (size === 1) {
      if (p + 16 > end) break;
      const hi = buf.readUInt32BE(p + 8);
      const lo = buf.readUInt32BE(p + 12);
      size = hi * 4294967296 + lo;
      header = 16;
    } else if (size === 0) {
      size = end - p;
    }
    if (size < header || p + size > end) break;
    boxes.push({ type, start: p, header, size });
    p += size;
  }
  return boxes;
}

function findBox(buf: Buffer, boxes: Box[], type: string): Box | undefined {
  for (const b of boxes) {
    if (b.type === type) return b;
  }
  return undefined;
}

function childrenOf(buf: Buffer, b: Box): Box[] {
  return parseBoxes(buf, b.start + b.header, b.start + b.size);
}

function readTkhdSize(buf: Buffer, b: Box): { width: number; height: number } {
  const end = b.start + b.size;
  if (end - b.start < b.header + 8) return { width: 0, height: 0 };
  // width/height はバージョンに依らずボックス末尾の 16.16 固定小数点
  const width = buf.readUInt32BE(end - 8) / 65536;
  const height = buf.readUInt32BE(end - 4) / 65536;
  return { width: Math.round(width), height: Math.round(height) };
}

function readSampleEntrySize(buf: Buffer, stsd: Box): { width: number; height: number } {
  // stsd: version/flags(4) + entry_count(4) + sample entry
  const p = stsd.start + stsd.header + 8;
  if (p + 36 > stsd.start + stsd.size) return { width: 0, height: 0 };
  const width = buf.readUInt16BE(p + 32);
  const height = buf.readUInt16BE(p + 34);
  return { width, height };
}

function readMvhdDuration(buf: Buffer, mvhd: Box): number | null {
  const p = mvhd.start + mvhd.header;
  if (p + 20 > mvhd.start + mvhd.size) return null;
  const version = buf[p];
  try {
    if (version === 1) {
      if (p + 32 > mvhd.start + mvhd.size) return null;
      const timescale = buf.readUInt32BE(p + 20);
      const hi = buf.readUInt32BE(p + 24);
      const lo = buf.readUInt32BE(p + 28);
      const duration = hi * 4294967296 + lo;
      return timescale > 0 ? duration / timescale : null;
    }
    const timescale = buf.readUInt32BE(p + 12);
    const duration = buf.readUInt32BE(p + 16);
    return timescale > 0 ? duration / timescale : null;
  } catch {
    return null;
  }
}

export function inspectMp4(buf: Buffer): VideoInfo | null {
  if (buf.length < 16) return null;
  const top = parseBoxes(buf, 0, buf.length);
  const moov = findBox(buf, top, "moov");
  if (!moov) return null;

  const moovChildren = childrenOf(buf, moov);
  let width = 0;
  let height = 0;

  for (const trak of moovChildren) {
    if (trak.type !== "trak") continue;
    const trakChildren = childrenOf(buf, trak);
    const mdia = findBox(buf, trakChildren, "mdia");
    if (!mdia) continue;
    const mdiaChildren = childrenOf(buf, mdia);
    const hdlr = findBox(buf, mdiaChildren, "hdlr");
    if (!hdlr) continue;
    const hp = hdlr.start + hdlr.header;
    if (hp + 12 > hdlr.start + hdlr.size) continue;
    const handler = buf.toString("latin1", hp + 8, hp + 12);
    if (handler !== "vide") continue;

    const tkhd = findBox(buf, trakChildren, "tkhd");
    if (tkhd) {
      const dims = readTkhdSize(buf, tkhd);
      if (dims.width > 0 && dims.height > 0) {
        width = dims.width;
        height = dims.height;
        break;
      }
    }
    const minf = findBox(buf, mdiaChildren, "minf");
    if (minf) {
      const stbl = findBox(buf, childrenOf(buf, minf), "stbl");
      if (stbl) {
        const stsd = findBox(buf, childrenOf(buf, stbl), "stsd");
        if (stsd) {
          const dims = readSampleEntrySize(buf, stsd);
          if (dims.width > 0 && dims.height > 0) {
            width = dims.width;
            height = dims.height;
            break;
          }
        }
      }
    }
  }

  const mvhd = findBox(buf, moovChildren, "mvhd");
  const durationSeconds = mvhd ? readMvhdDuration(buf, mvhd) : null;

  if (width === 0 || height === 0) return null;
  return { width, height, durationSeconds };
}

function isXmpUuid(buf: Buffer, b: Box): boolean {
  if (b.type !== "uuid") return false;
  const p = b.start + b.header;
  if (b.size - b.header < 16) return false;
  return buf.toString("hex", p, p + 16).toUpperCase() === XMP_UUID;
}

/**
 * 削除対象のボックスを、同じ長さの free ボックスで置き換える。
 * 長さを変えないのは、moov が mdat より前にある fast-start 動画で
 * stco/co64 の絶対オフセットを壊さないため（サイズ再計算方式だと再生が壊れる）。
 */
function freeBox(b: Box): Buffer {
  const out = Buffer.alloc(b.size);
  if (b.header === 16) {
    out.writeUInt32BE(1, 0);
    out.write("free", 4, "latin1");
    const hi = Math.floor(b.size / 4294967296);
    out.writeUInt32BE(hi, 8);
    out.writeUInt32BE(b.size - hi * 4294967296, 12);
  } else {
    out.writeUInt32BE(b.size, 0);
    out.write("free", 4, "latin1");
  }
  return out;
}

const MAX_MP4_DEPTH = 16;

function stripRange(
  buf: Buffer,
  start: number,
  end: number,
  parent: string,
  depth = 0
): { out: Buffer; changed: boolean; covered: boolean } | null {
  // 深く入れ子にした細工MP4で再帰＋各階層の全量コピーを繰り返させない
  if (depth > MAX_MP4_DEPTH) return null;
  const boxes = parseBoxes(buf, start, end);
  if (boxes.length === 0) return null;

  const last = boxes[boxes.length - 1];
  let covered = last.start + last.size === end;
  const parts: Buffer[] = [];
  let changed = false;

  for (const b of boxes) {
    // udta は GPS（©xyz）・端末名・作成アプリなどのメタデータ置き場
    const isUdta = b.type === "udta";
    // moov 直下の meta は iTunes 系メタデータ
    const isMeta = b.type === "meta" && parent === "moov";
    if (isUdta || isMeta || isXmpUuid(buf, b)) {
      parts.push(freeBox(b));
      changed = true;
      continue;
    }

    if (MP4_CONTAINERS.has(b.type)) {
      const inner = stripRange(buf, b.start + b.header, b.start + b.size, b.type, depth + 1);
      if (inner && inner.changed) {
        const header = Buffer.alloc(b.header);
        buf.copy(header, 0, b.start, b.start + b.header);
        parts.push(Buffer.concat([header, inner.out]));
        changed = true;
        covered = covered && inner.covered;
        continue;
      }
    }
    parts.push(buf.subarray(b.start, b.start + b.size));
  }

  // 変更なし階層はコピーせず元のビューを返す（階層ごとの全量コピー防止）
  if (!changed) return { out: buf.subarray(start, end), changed, covered };
  return { out: Buffer.concat(parts), changed, covered };
}

export function stripMp4Metadata(buf: Buffer): Buffer {
  try {
    const res = stripRange(buf, 0, buf.length, "root");
    if (!res || !res.changed || !res.covered) return buf;
    return res.out;
  } catch {
    return buf;
  }
}

// ---- WebM / Matroska ----

function readVint(buf: Buffer, p: number, isId: boolean): { value: number; length: number } | null {
  if (p >= buf.length) return null;
  const first = buf[p];
  if (first === 0) return null;
  let len = 1;
  for (let mask = 0x80; mask > 0 && (first & mask) === 0; mask >>= 1) len++;
  if (len > 8 || p + len > buf.length) return null;
  let value = isId ? first : first & (0xff >> len);
  for (let i = 1; i < len; i++) value = value * 256 + buf[p + i];
  return { value, length: len };
}

const EBML_SEGMENT = 0x18538067;
const EBML_TRACKS = 0x1654ae6b;
const EBML_TRACK_ENTRY = 0xae;
const EBML_VIDEO = 0xe0;
const EBML_PIXEL_WIDTH = 0xb0;
const EBML_PIXEL_HEIGHT = 0xba;

export function inspectWebm(buf: Buffer): VideoInfo | null {
  let width = 0;
  let height = 0;
  let steps = 0;

  const walk = (start: number, end: number, depth: number): void => {
    if (depth > 6) return;
    let p = start;
    while (p < end && steps < 100000) {
      steps++;
      const id = readVint(buf, p, true);
      if (!id) return;
      const size = readVint(buf, p + id.length, false);
      if (!size) return;
      const dataStart = p + id.length + size.length;
      let dataEnd = dataStart + size.value;
      if (dataEnd > end || size.value >= 0x00ffffffffffffff) dataEnd = end;
      if (id.value === EBML_PIXEL_WIDTH || id.value === EBML_PIXEL_HEIGHT) {
        let v = 0;
        for (let i = dataStart; i < dataEnd && i < dataStart + 8; i++) v = v * 256 + buf[i];
        if (id.value === EBML_PIXEL_WIDTH) width = v;
        else height = v;
      } else if (
        id.value === EBML_SEGMENT ||
        id.value === EBML_TRACKS ||
        id.value === EBML_TRACK_ENTRY ||
        id.value === EBML_VIDEO
      ) {
        walk(dataStart, dataEnd, depth + 1);
      }
      if (dataEnd <= p) return;
      p = dataEnd;
    }
  };

  try {
    walk(0, buf.length, 0);
  } catch {
    return null;
  }
  if (width === 0 || height === 0) return null;
  return { width, height, durationSeconds: null };
}

// ---- AVI (RIFF) ----

export function inspectAvi(buf: Buffer): VideoInfo | null {
  if (buf.length < 12) return null;
  if (buf.toString("latin1", 0, 4) !== "RIFF") return null;
  let p = 12;
  while (p + 8 <= buf.length) {
    const id = buf.toString("latin1", p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    const dataStart = p + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > buf.length) break;
    if (id === "avih" && size >= 40) {
      const width = buf.readUInt32LE(dataStart + 32);
      const height = buf.readUInt32LE(dataStart + 36);
      if (width > 0 && height > 0) {
        const microSecPerFrame = buf.readUInt32LE(dataStart);
        const totalFrames = buf.readUInt32LE(dataStart + 16);
        const durationSeconds =
          microSecPerFrame > 0 ? (microSecPerFrame * totalFrames) / 1e6 : null;
        return { width, height, durationSeconds };
      }
    }
    p = dataEnd + (size % 2);
  }
  return null;
}

export function inspectVideo(buf: Buffer, mime: string): VideoInfo | null {
  if (mime === "video/mp4" || mime === "video/quicktime") return inspectMp4(buf);
  if (mime === "video/webm") return inspectWebm(buf);
  if (mime === "video/x-msvideo") return inspectAvi(buf);
  return null;
}

export function stripVideoMetadata(buf: Buffer, mime: string): Buffer {
  if (mime === "video/mp4" || mime === "video/quicktime") return stripMp4Metadata(buf);
  // WebM の Tags は現状保持（寸法ガードのみ）
  return buf;
}
