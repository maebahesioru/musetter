import { need } from "./db";

const at = (b: Buffer, p: number, n = 4) => b.toString("ascii", p, p + n);
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
type Size = [number, number];
type Audio = { seconds: number; out?: Buffer | undefined } | undefined;
const rateOk = (n: number) => n >= 8000 && n <= 192000,
  channelsOk = (n: number) => n > 0 && n < 9;

const L3 = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  V2 = [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const frame = (b: Buffer, o: number) => {
  const h = o + 4 <= b.length ? b.readUInt32BE(o) : 0,
    v = (h >>> 19) & 3,
    l = (h >>> 17) & 3,
    i = ((h >>> 12) & 15) - 1,
    s = (h >>> 10) & 3;
  if (h >>> 21 !== 2047 || v === 1 || !l || i < 0 || i > 13 || s > 2) return;
  const rate = ([44100, 48000, 32000][s] ?? 0) >> (v === 3 ? 0 : v ? 1 : 2),
    n = l === 3 ? 384 : l === 2 || v === 3 ? 1152 : 576;
  return {
    size:
      Math.floor(
        ((n / 8) *
          ((v === 3
            ? [L3, [32, ...L3.slice(2), 384], L3.map((_, k) => k * 32 + 32)]
            : [V2, V2, [32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256]]
          )[l - 1]?.[i] ?? 0) *
          1000) /
          rate,
      ) +
      ((h >>> 9) & 1),
    rate,
    n,
  };
};
const mp3 = (b: Buffer): Audio => {
  let p = 0,
    end = b.length,
    samples = 0;
  while (p + 10 <= end && at(b, p, 3) === "ID3") {
    const size = b.subarray(p + 6, p + 10).reduce((s, x) => (s << 7) | (x & 127), 0);
    p += size + (b.readUInt8(p + 5) & 16 ? 20 : 10);
    if (!size || p > end) return;
  }
  const last = Math.min(end - 4, p + 1048576);
  while (p <= last && !frame(b, p + (frame(b, p)?.size ?? NaN))) p++;
  if (p > last) return;
  if (end - 128 >= p && at(b, end - 128, 3) === "TAG") end -= 128;
  if (end - 32 >= p && at(b, end - 32, 8) === "APETAGEX") {
    const n = b.readUInt32LE(end - 20);
    if (n >= 32 && n <= end - p) end -= n;
  }
  let q = p;
  while (q + 4 <= end) {
    const f = frame(b, q);
    if (!f || q + f.size > end) return;
    q += f.size;
    samples += f.n;
  }
  const first = frame(b, p);
  return first && samples && q === end
    ? { seconds: samples / first.rate, out: b.subarray(p, end) }
    : undefined;
};

const wav = (b: Buffer): Audio => {
  const found: Record<string, Buffer> = {};
  let p = 12,
    n = 0;
  if (at(b, 0) !== "RIFF" || at(b, 8) !== "WAVE" || b.readUInt32LE(4) + 8 > b.length) return;
  while (p + 8 <= b.length) {
    const size = b.readUInt32LE(p + 4),
      q = p + 8 + size;
    if (q > b.length || n++ >= 100000) return;
    found[at(b, p)] ??= b.subarray(p + 8, q);
    p = q + (size & 1);
  }
  const { "fmt ": f, fact, data } = found;
  if (p !== b.length || !f || f.length < 16 || !data?.length) return;
  const channels = f.readUInt16LE(2),
    rate = f.readUInt32LE(4),
    bytes = f.readUInt32LE(8),
    bits = f.readUInt16LE(14);
  if (!rateOk(rate) || !channelsOk(channels) || bits < 8 || bits > 32 || !bytes) return;
  const body = Buffer.concat([
    Buffer.from("WAVE"),
    ...Object.entries({ "fmt ": f, fact, data }).flatMap(([k, d]) =>
      d ? [Buffer.from(k), u32(d.length), d, Buffer.alloc(d.length & 1)] : [],
    ),
  ]);
  return {
    seconds:
      data.length /
      (/^[13]$/.test("" + f.readUInt16LE(0)) ? rate * Math.ceil(bits / 8) * channels : bytes),
    out: Buffer.concat([Buffer.from("RIFF"), u32(body.length), body]),
  };
};

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let v = i << 24;
  for (let k = 0; k < 8; k++) v = (v << 1) ^ (v < 0 ? 0x04c11db7 : 0);
  return v;
});
const seal = (page: Buffer) => {
  page.writeUInt32LE(0, 22);
  page.writeUInt32LE(
    page.reduce((c, x) => ((c << 8) ^ (CRC[(c >>> 24) ^ x] ?? 0)) >>> 0, 0),
    22,
  );
  return page;
};
const vorbis = (d: Buffer, type: number) => d[0] === type && at(d, 1, 6) === "vorbis";
const uncomment = (d: Buffer, p: number, tail: number[]) => {
  const magic = p,
    next = () => (p + 4 > d.length ? NaN : d.readUInt32LE((p += 4) - 4)),
    end = next() + p;
  p = end;
  let n = p <= d.length ? next() : NaN;
  if (!(n >= 0)) return;
  while (n--) {
    p = next() + p;
    if (!(p <= d.length)) return;
  }
  return !tail.length || d[p] === 1
    ? Buffer.concat([
        Buffer.from(at(d, 0, magic)),
        d.subarray(magic, end),
        u32(0),
        Buffer.from(tail),
      ])
    : undefined;
};
const ogg = (b: Buffer): Audio => {
  const pages: Size[] = [],
    packets: { d: Buffer; page: number; last: boolean }[] = [];
  let p = 0,
    segments = 0,
    count = 0,
    open = 0,
    parts: Buffer[] = [];
  while (p < b.length) {
    const n = b[p + 26] ?? NaN,
      page = pages.length;
    let q = p + 27 + n;
    if (
      !(q <= b.length) ||
      at(b, p) !== "OggS" ||
      b[p + 4] ||
      (segments += n) > Math.max(200000, b.length >> 2) ||
      page >= 100000 ||
      b.readUInt32LE(p + 14) !== b.readUInt32LE(14) ||
      b.readUInt32LE(p + 18) !== page ||
      !(b.readUInt8(p + 5) & 2) === !page
    )
      return;
    for (let s = 0; s < n; s++) {
      const len = b.readUInt8(p + 27 + s);
      if (count < 4) parts.push(b.subarray(q, q + len));
      q += len;
      open = 1;
      if (len < 255) {
        if (count++ < 4) packets.push({ d: Buffer.concat(parts), page, last: s === n - 1 });
        parts = [];
        open = 0;
      }
    }
    if (q > b.length) return;
    pages.push([p, (p = q)]);
  }
  const [first, second, third = first] = packets,
    [[start, stop] = [0, 0]] = pages;
  if (!first || !second || !third) return;
  const { d: id, page, last } = first,
    { d: tags } = second,
    { d: setup } = third,
    opus = at(id, 0, 8) === "OpusHead",
    k = opus ? 2 : 3,
    granule = Number(b.readBigUInt64LE((pages.at(-1)?.[0] ?? 0) + 6));
  if (
    count + open <= k ||
    granule > Number.MAX_SAFE_INTEGER ||
    id.length < (opus ? 19 : 30) ||
    !rateOk(id.readUInt32LE(12)) ||
    !channelsOk(id.readUInt8(opus ? 9 : 11)) ||
    !(opus
      ? id.readUInt8(8) < 16 && at(tags, 0, 8) === "OpusTags"
      : vorbis(id, 1) && vorbis(setup, 5) && vorbis(tags, 3))
  )
    return;
  const comment = uncomment(tags, opus ? 8 : 7, opus ? [] : [1]),
    samples = granule - (opus ? id.readUInt16LE(10) : 0),
    final = packets[k - 1];
  if (!comment || !final || samples <= 0) return;
  const head = [comment, ...(opus ? [] : [setup])],
    lacing = head.flatMap((d) => [
      ...Array.from({ length: Math.floor(d.length / 255) }, () => 255),
      d.length % 255,
    ]),
    h = final.page;
  return {
    seconds: samples / (opus ? 48000 : id.readUInt32LE(12)),
    out:
      page || !last || !final.last || lacing.length > 255
        ? undefined
        : Buffer.concat([
            b.subarray(start, stop),
            seal(
              Buffer.concat([
                Buffer.from("OggS"),
                Buffer.alloc(10),
                b.subarray(14, 18),
                u32(1),
                u32(0),
                Buffer.from([lacing.length, ...lacing]),
                ...head,
              ]),
            ),
            ...pages.slice(h + 1).map(([s, e], i) => {
              const copy = b.subarray(s, e);
              if (h === 1) return copy;
              const next = Buffer.from(copy);
              next.writeUInt32LE(i + 2, 18);
              return seal(next);
            }),
          ]),
  };
};

const unGps = (seg: Buffer) => {
  const out = Buffer.from(seg),
    le = at(out, 10, 2) === "II",
    u = (o: number, n: number) => (le ? out.readUIntLE(o, n) : out.readUIntBE(o, n)),
    len = out.length;
  if (len < 18 || at(out, 4) !== "Exif" || !/^(II|MM)$/.test(out.toString("latin1", 10, 12)))
    return out;
  const entries = (ifd: number, f: (e: number) => void) => {
    if (ifd + 2 <= len)
      for (let k = 0, n = u(ifd, 2), e = ifd + 2; k < n && e + 12 <= len; k++, e += 12) f(e);
  };
  entries(10 + u(14, 4), (e) => {
    if (u(e, 2) !== 0x8825) return;
    const gps = 10 + u(e + 8, 4);
    entries(gps, (g) => {
      const bytes = u(g + 4, 4) * ([0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8][u(g + 2, 2)] ?? 0),
        from = 10 + u(g + 8, 4);
      if (bytes > 4) out.fill(0, Math.min(from, len), Math.min(from + bytes, len));
      out.fill(0, g, g + 12);
    });
    if (gps + 2 <= len) out.fill(0, gps, gps + 2);
    out.fill(0, e, e + 12);
  });
  return out;
};
const jpeg = (b: Buffer): [Size | undefined, Buffer] => {
  const out = [b.subarray(0, 2)];
  let i = 2,
    size: Size | undefined;
  while (i + 3 < b.length) {
    let j = i;
    while (b[j] === 255) j++;
    const m = b[j] ?? -1,
      alone = m === 0xd8 || m === 1 || (m >= 0xd0 && m < 0xd8),
      len = j + 3 > b.length ? 0 : b.readUInt16BE(j + 1),
      end = j + 1 + (alone ? 0 : len);
    if (
      !alone &&
      !size &&
      len > 1 &&
      j > i &&
      m >= 0xc0 &&
      m < 0xd0 &&
      m !== 0xc4 &&
      m !== 0xc8 &&
      m !== 0xcc &&
      j + 8 <= b.length
    )
      size = [b.readUInt16BE(j + 6), b.readUInt16BE(j + 4)];
    if (j === i || (!alone && (m < 0 || m === 0xd9 || m === 0xda || len < 2 || end > b.length))) {
      out.push(b.subarray(i));
      break;
    }
    const seg = b.subarray(i, end);
    if (m === 0xe1 && at(b, j + 2) === "Exif") out.push(unGps(seg));
    else if (
      m !== 0xed &&
      m !== 0xfe &&
      !(m === 0xe1 && at(b, j + 2, 29) === "http://ns.adobe.com/xap/1.0/")
    )
      out.push(seg);
    i = end;
  }
  if (out.length < 2) out.push(b.subarray(i));
  return [size, Buffer.concat(out)];
};
const chunks = (
  b: Buffer,
  i: number,
  extra: number,
  nameAt: number,
  size: (o: number) => number,
  drop: RegExp,
) => {
  const out = [b.subarray(0, i)];
  while (i + 8 <= b.length) {
    const end = i + extra + size(i),
      name = at(b, i + nameAt);
    if (end > b.length) break;
    if (!drop.test(name)) out.push(b.subarray(i, end));
    i = end;
    if (nameAt && name === "IEND") break;
  }
  return Buffer.concat([...out, b.subarray(i)]);
};
const gif = (b: Buffer) => {
  const flags = b[10] ?? 0;
  let i = 13 + (flags & 128 ? 6 << (flags & 7) : 0);
  if (b.length < 13 || i > b.length) return b;
  const out = [b.subarray(0, i)];
  while (b[i] === 0x21 && i + 2 <= b.length) {
    let j = i + 2;
    for (let n = b[j]; n; n = b[j]) j += 1 + n;
    if (j < b.length) j++;
    if (j > b.length) break;
    if (b[i + 1] !== 0xfe && !(b[i + 1] === 0xff && j >= i + 13 && at(b, i + 2, 8) === "XMP Data"))
      out.push(b.subarray(i, j));
    i = j;
  }
  return Buffer.concat([...out, b.subarray(i)]);
};
const webp = (b: Buffer): [Size | undefined, Buffer] => {
  const type = at(b, 12),
    bits = b.readUInt32LE(21),
    out = Buffer.from(
      chunks(b, 12, 8, 0, (o) => b.readUInt32LE(o + 4) + (b.readUInt8(o + 4) & 1), /^(EXIF|XMP )$/),
    );
  if (at(out, 12) === "VP8X" && out.length > 20) out.writeUInt8(out.readUInt8(20) & ~12, 20);
  out.writeUInt32LE(out.length - 8, 4);
  return [
    type === "VP8X"
      ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
      : type === "VP8 " && b.readUIntBE(23, 3) === 0x9d012a
        ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
        : type === "VP8L" && b[20] === 0x2f
          ? [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
          : undefined,
    out,
  ];
};

type Box = { type: string; start: number; from: number; end: number };
const boxes = (b: Buffer, p: number, end: number) => {
  const list: Box[] = [];
  while (p + 8 <= end) {
    const n = b.readUInt32BE(p),
      long = n === 1,
      head = long ? 16 : 8,
      size = !long ? n || end - p : p + 16 > end ? 0 : Number(b.readBigUInt64BE(p + 8));
    if (size < head || p + size > end) break;
    list.push({
      type: b.toString("latin1", p + 4, p + 8),
      start: p,
      from: p + head,
      end: p + size,
    });
    p += size;
  }
  return list;
};
const mp4 = (b: Buffer): [Size | undefined, Buffer] => {
  const out = Buffer.from(b),
    find = (list: Box[], type: string) => list.find((x) => x.type === type),
    inside = (x?: Box) => (x ? boxes(b, x.from, x.end) : []),
    pair = (x: number, y: number, f: (o: number) => number): Size => [f(x), f(y)];
  let whole = true,
    size: Size | undefined;
  const walk = (from: number, end: number, parent = "", depth = 0) => {
    const list = depth > 16 ? [] : boxes(b, from, end);
    let changed = false;
    for (const x of list) {
      if (
        x.type === "udta" ||
        (x.type === "meta" && parent === "moov") ||
        (x.type === "uuid" &&
          x.end - x.from > 15 &&
          b.toString("hex", x.from, x.from + 16) === "be7acfcb97a942e89c71999491e3afac")
      ) {
        const n = x.end - x.start,
          long = x.from - x.start > 8;
        out.fill(0, x.start, x.end);
        out.writeUInt32BE(long ? 1 : n, x.start);
        out.write("free", x.start + 4);
        if (long) out.writeBigUInt64BE(BigInt(n), x.start + 8);
        changed = true;
      } else if (
        /^(moov|trak|mdia|minf|stbl|edts|dinf|mvex|moof|traf|ilst)$/.test(x.type) &&
        walk(x.from, x.end, x.type, depth + 1)
      )
        changed = true;
    }
    if (changed && list.at(-1)?.end !== end) whole = false;
    return changed;
  };
  for (const trak of inside(find(boxes(b, 0, b.length), "moov"))) {
    const kids = trak.type === "trak" ? inside(trak) : [],
      media = inside(find(kids, "mdia")),
      hdlr = find(media, "hdlr"),
      tkhd = find(kids, "tkhd"),
      stsd = find(inside(find(inside(find(media, "minf")), "stbl")), "stsd");
    if (
      !hdlr ||
      hdlr.from + 12 > hdlr.end ||
      b.toString("latin1", hdlr.from + 8, hdlr.from + 12) !== "vide"
    )
      continue;
    size = [
      tkhd && tkhd.end - tkhd.from > 7
        ? pair(tkhd.end - 8, tkhd.end - 4, (o) => Math.round(b.readUInt32BE(o) / 65536))
        : undefined,
      stsd && stsd.from + 44 <= stsd.end
        ? pair(40, 42, (o) => b.readUInt16BE(stsd.from + o))
        : undefined,
    ].find((s) => s?.[0] && s[1]);
    if (size) break;
  }
  return [size, walk(0, b.length) && whole ? out : b];
};
const webm = (b: Buffer): Size => {
  let steps = 0;
  const size: Size = [0, 0],
    vint = (p: number, id?: boolean) => {
      const first = b[p] ?? 0,
        n = Math.clz32(first) - 23;
      return first && p + n <= b.length
        ? {
            value: b
              .subarray(p + 1, p + n)
              .reduce((v, x) => v * 256 + x, id ? first : first & (255 >> n)),
            next: p + n,
          }
        : undefined;
    };
  const walk = (p: number, end: number, depth: number) => {
    if (depth > 6) return;
    while (p < end && steps++ < 100000) {
      const head = vint(p, true),
        body = head && vint(head.next);
      if (!body) return;
      const { value: id } = head,
        { next: from } = body,
        to = Math.min(from + body.value, end);
      if (id === 0xb0 || id === 0xba)
        size[id === 0xb0 ? 0 : 1] = b
          .subarray(from, Math.min(to, from + 8))
          .reduce((v, x) => v * 256 + x, 0);
      else if ([0x18538067, 0x1654ae6b, 0xae, 0xe0].includes(id)) walk(from, to, depth + 1);
      if (to <= p) return;
      p = to;
    }
  };
  walk(0, b.length, 0);
  return size;
};
const avi = (b: Buffer): Size | undefined => {
  for (let p = 12; p + 8 <= b.length;) {
    const n = b.readUInt32LE(p + 4),
      end = p + 8 + n;
    if (end > b.length) return undefined;
    if (b.toString("latin1", p, p + 4) === "avih" && n >= 40) {
      const size: Size = [b.readUInt32LE(p + 40), b.readUInt32LE(p + 44)];
      if (size[0] && size[1]) return size;
    }
    p = end + (n % 2);
  }
  return undefined;
};

export type MediaType =
  | `image/${"jpeg" | "png" | "gif" | "webp"}`
  | `video/${"mp4" | "webm" | "quicktime" | "x-msvideo"}`
  | `audio/${"mpeg" | "wav" | "ogg"}`;
export const cleanMedia = (b: Buffer, type: MediaType): Buffer => {
  const again = "してからアップロードしてください。";
  if (type.startsWith("audio")) {
    const a = (type === "audio/mpeg" ? mp3 : type === "audio/wav" ? wav : ogg)(b);
    need(!a || a.seconds <= 21600, "音声が長すぎます（上限: 6時間）。分割" + again);
    need(a?.out, "音声を読み取れませんでした。ファイルが破損している可能性があります。");
    return a.out;
  }
  if (type.startsWith("video")) {
    const [size, out] =
      type === "video/webm"
        ? ([webm(b), b] as const)
        : type === "video/x-msvideo"
          ? ([avi(b), b] as const)
          : mp4(b);
    need(
      !size?.[0] || !size[1] || Math.max(...size) <= 8192,
      "動画の解像度が大きすぎます（上限: 一辺8192px）。縮小" + again,
    );
    return out;
  }
  const png = type === "image/png",
    [size, out] = png
      ? ([
          b.length > 23 && at(b, 12) === "IHDR"
            ? [b.readUInt32BE(16), b.readUInt32BE(20)]
            : undefined,
          chunks(b, 8, 12, 4, (o) => b.readUInt32BE(o), /^(eXIf|tEXt|iTXt|zTXt|tIME)$/),
        ] as const)
      : type === "image/gif"
        ? ([[b.readUInt16LE(6), b.readUInt16LE(8)], gif(b)] as const)
        : type === "image/jpeg"
          ? jpeg(b)
          : b.length < 30
            ? ([undefined, b] as const)
            : webp(b);
  need(
    size?.[0] && size[1],
    "画像を読み取れませんでした。ファイルが破損している可能性があります。",
  );
  need(
    Math.max(...size) <= 10000 && size[0] * size[1] <= 3e7,
    "画像の解像度が大きすぎます（上限: 一辺10000px・3000万画素）。縮小" + again,
  );
  return out;
};
