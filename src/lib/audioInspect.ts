// 音声ファイル（MP3/WAV/OGG）の構造検査とメタデータ除去。
// 目的:
//  - 再生時に過大なメモリを確保させる不正なサンプルレート/チャンネル/長さを拒否する
//  - ID3v2/ID3v1/APEv2、WAV の LIST/id3/bext 等、Ogg Vorbis/Opus のコメントを除去する
//  - 解析できないファイルは保存しない（画像・動画と同じ方針）
// ffprobe は本番コンテナに無いため、コンテナ構造を自前で走査する。

export const MAX_AUDIO_DURATION_SECONDS = 6 * 60 * 60;
const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MAX_CHANNELS = 8;
const MIN_BITS_PER_SAMPLE = 8;
const MAX_BITS_PER_SAMPLE = 32;
// 極小チャンク/ページの大量配置によるメモリ増幅を防ぐ上限。
const MAX_WAV_CHUNKS = 100_000;
const MAX_OGG_PAGES = 100_000;
// セグメント総数の上限。極小/空セグメントを大量に並べた細工ファイルで
// パケットオブジェクトを量産させてヒープを膨らませる増幅を防ぐ。
// 正規のOpus/Vorbisは1セグメントあたり平均数十バイト以上あるため、
// ファイルサイズ/4 を上限にしても正規ファイルは当たらない。
const MAX_OGG_SEGMENTS_BASE = 200_000;

export interface AudioInfo {
  format: "mp3" | "wav" | "ogg";
  durationSeconds: number;
  sampleRate: number;
  channels: number;
}

function readU16LE(buf: Buffer, offset: number): number {
  return buf.readUInt16LE(offset);
}

function readU32LE(buf: Buffer, offset: number): number {
  return buf.readUInt32LE(offset);
}

function writeU32LE(value: number): Buffer {
  const out = Buffer.alloc(4);
  out.writeUInt32LE(value >>> 0, 0);
  return out;
}

function isSampleRateValid(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_SAMPLE_RATE && value <= MAX_SAMPLE_RATE;
}

function isChannelsValid(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= MAX_CHANNELS;
}

// ---------------------------------------------------------------------------
// MP3
// ---------------------------------------------------------------------------

const MP3_BITRATES_V1: Record<number, number[]> = {
  1: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
};
const MP3_BITRATES_V2: Record<number, number[]> = {
  1: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  3: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MP3_SAMPLE_RATES: Record<string, number[]> = {
  "1": [44100, 48000, 32000],
  "2": [22050, 24000, 16000],
  "25": [11025, 12000, 8000],
};

interface Mp3Header {
  frameLength: number;
  sampleRate: number;
  channels: number;
  samplesPerFrame: number;
  bitrateKbps: number;
}

function parseMp3Header(buf: Buffer, offset: number): Mp3Header | null {
  if (offset < 0 || offset + 4 > buf.length) return null;
  if (buf[offset] !== 0xff || (buf[offset + 1] & 0xe0) !== 0xe0) return null;

  const versionBits = (buf[offset + 1] >> 3) & 3;
  if (versionBits === 1) return null;
  const layerBits = (buf[offset + 1] >> 1) & 3;
  if (layerBits === 0) return null;
  const bitrateIndex = (buf[offset + 2] >> 4) & 0xf;
  if (bitrateIndex === 0 || bitrateIndex === 15) return null;
  const sampleRateIndex = (buf[offset + 2] >> 2) & 3;
  if (sampleRateIndex === 3) return null;
  const padding = (buf[offset + 2] >> 1) & 1;

  const versionKey = versionBits === 3 ? "1" : versionBits === 2 ? "2" : "25";
  const layer = layerBits === 3 ? 1 : layerBits === 2 ? 2 : 3;
  const bitrateTable = versionKey === "1" ? MP3_BITRATES_V1[layer] : MP3_BITRATES_V2[layer];
  const sampleRate = MP3_SAMPLE_RATES[versionKey][sampleRateIndex];
  const bitrateKbps = bitrateTable[bitrateIndex];
  if (!sampleRate || !bitrateKbps || !isSampleRateValid(sampleRate)) return null;

  const samplesPerFrame = layer === 1 ? 384 : layer === 2 ? 1152 : versionKey === "1" ? 1152 : 576;
  const frameLength = Math.floor((samplesPerFrame / 8) * bitrateKbps * 1000 / sampleRate) + padding;
  if (frameLength < 4) return null;

  const channelMode = (buf[offset + 3] >> 6) & 3;
  const channels = channelMode === 3 ? 1 : 2;
  return { frameLength, sampleRate, channels, samplesPerFrame, bitrateKbps };
}

function skipMp3LeadingId3v2(buf: Buffer): number | null {
  let offset = 0;
  while (offset + 10 <= buf.length && buf.toString("ascii", offset, offset + 3) === "ID3") {
    const flags = buf[offset + 5];
    const size =
      ((buf[offset + 6] & 0x7f) << 21) |
      ((buf[offset + 7] & 0x7f) << 14) |
      ((buf[offset + 8] & 0x7f) << 7) |
      (buf[offset + 9] & 0x7f);
    const footer = (flags & 0x10) !== 0 ? 10 : 0;
    const total = 10 + size + footer;
    if (size <= 0 || total <= 10 || offset + total > buf.length) return null;
    offset += total;
  }
  return offset;
}

function findMp3FrameStart(buf: Buffer, start: number): number {
  const limit = Math.min(buf.length - 4, start + 1024 * 1024);
  for (let offset = start; offset <= limit; offset++) {
    const header = parseMp3Header(buf, offset);
    if (!header) continue;
    if (offset + header.frameLength > buf.length) continue;
    // 連続する次フレームが存在する位置だけをフレーム先頭として採用する。
    // ID3v2 内の偶然の FF Ex バイト列を音声と誤認しないための確認。
    if (parseMp3Header(buf, offset + header.frameLength)) return offset;
  }
  return -1;
}

function stripMp3TrailingTags(buf: Buffer, start: number): number {
  let end = buf.length;
  if (end - 128 >= start && buf.toString("ascii", end - 128, end - 125) === "TAG") {
    end -= 128;
  }
  if (end - 32 >= start && buf.toString("ascii", end - 32, end - 24) === "APETAGEX") {
    const size = readU32LE(buf, end - 20);
    if (size >= 32 && size <= end - start) end -= size;
  }
  return end;
}

interface Mp3Layout {
  start: number;
  end: number;
  frames: number;
  totalSamples: number;
  sampleRate: number;
  channels: number;
}

function parseMp3Layout(buf: Buffer): Mp3Layout | null {
  const afterTags = skipMp3LeadingId3v2(buf);
  if (afterTags === null || afterTags >= buf.length) return null;
  const start = findMp3FrameStart(buf, afterTags);
  if (start < 0) return null;
  const first = parseMp3Header(buf, start);
  if (!first) return null;
  const end = stripMp3TrailingTags(buf, start);
  if (end <= start) return null;

  let offset = start;
  let frames = 0;
  let totalSamples = 0;
  while (offset + 4 <= end) {
    const header = parseMp3Header(buf, offset);
    if (!header) {
      // 末尾の 0 埋めだけは許容する。それ以外は破損として拒否する。
      let onlyZero = true;
      for (let i = offset; i < end; i++) {
        if (buf[i] !== 0) { onlyZero = false; break; }
      }
      if (!onlyZero) return null;
      break;
    }
    if (offset + header.frameLength > end) return null;
    offset += header.frameLength;
    frames++;
    totalSamples += header.samplesPerFrame;
  }
  if (frames === 0 || offset !== end) return null;
  return {
    start,
    end,
    frames,
    totalSamples,
    sampleRate: first.sampleRate,
    channels: first.channels,
  };
}

function inspectMp3(buf: Buffer): AudioInfo | null {
  const layout = parseMp3Layout(buf);
  if (!layout) return null;
  const durationSeconds = layout.totalSamples / layout.sampleRate;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
  return {
    format: "mp3",
    durationSeconds,
    sampleRate: layout.sampleRate,
    channels: layout.channels,
  };
}

function stripMp3Metadata(buf: Buffer): Buffer | null {
  const layout = parseMp3Layout(buf);
  if (!layout) return null;
  return buf.subarray(layout.start, layout.end);
}

// ---------------------------------------------------------------------------
// WAV
// ---------------------------------------------------------------------------

interface WavChunk {
  id: string;
  size: number;
  dataStart: number;
}

const WAV_METADATA_CHUNKS = new Set(["LIST", "id3 ", "ID3 ", "bext", "iXML", "XMP ", "_PMX", "PAD ", "cue ", "smpl", "inst"]);

function parseWavChunks(buf: Buffer): WavChunk[] | null {
  if (buf.length < 12) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;
  const riffSize = readU32LE(buf, 4);
  if (riffSize === 0xffffffff || riffSize + 8 > buf.length) return null;

  const chunks: WavChunk[] = [];
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = readU32LE(buf, offset + 4);
    const dataStart = offset + 8;
    if (dataStart + size > buf.length) return null;
    if (chunks.length >= MAX_WAV_CHUNKS) return null;
    chunks.push({ id, size, dataStart });
    offset = dataStart + size + (size & 1);
    if (offset > buf.length) return null;
  }
  if (offset !== buf.length) return null;
  return chunks;
}

function inspectWav(buf: Buffer): AudioInfo | null {
  const chunks = parseWavChunks(buf);
  if (!chunks) return null;
  const fmt = chunks.find((c) => c.id === "fmt ");
  const data = chunks.find((c) => c.id === "data");
  if (!fmt || !data || fmt.size < 16 || data.size <= 0) return null;

  const audioFormat = readU16LE(buf, fmt.dataStart);
  const channels = readU16LE(buf, fmt.dataStart + 2);
  const sampleRate = readU32LE(buf, fmt.dataStart + 4);
  const byteRate = readU32LE(buf, fmt.dataStart + 8);
  const bitsPerSample = readU16LE(buf, fmt.dataStart + 14);
  if (!isSampleRateValid(sampleRate) || !isChannelsValid(channels)) return null;
  if (bitsPerSample < MIN_BITS_PER_SAMPLE || bitsPerSample > MAX_BITS_PER_SAMPLE) return null;
  if (byteRate <= 0) return null;

  let durationSeconds: number;
  if (audioFormat === 1 || audioFormat === 3) {
    const bytesPerSample = Math.max(1, Math.ceil(bitsPerSample / 8));
    const bytesPerFrame = bytesPerSample * channels;
    durationSeconds = data.size / (sampleRate * bytesPerFrame);
  } else {
    durationSeconds = data.size / byteRate;
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
  return { format: "wav", durationSeconds, sampleRate, channels };
}

function makeWavChunk(id: string, payload: Buffer): Buffer {
  const padding = payload.length & 1;
  const out = Buffer.alloc(8 + payload.length + padding);
  out.write(id, 0, 4, "ascii");
  out.writeUInt32LE(payload.length, 4);
  payload.copy(out, 8);
  return out;
}

function stripWavMetadata(buf: Buffer): Buffer | null {
  const chunks = parseWavChunks(buf);
  if (!chunks) return null;
  const fmt = chunks.find((c) => c.id === "fmt ");
  const data = chunks.find((c) => c.id === "data");
  if (!fmt || !data || fmt.size < 16 || data.size <= 0) return null;

  const outChunks: Buffer[] = [];
  outChunks.push(makeWavChunk("fmt ", buf.subarray(fmt.dataStart, fmt.dataStart + fmt.size)));
  const fact = chunks.find((c) => c.id === "fact");
  if (fact) outChunks.push(makeWavChunk("fact", buf.subarray(fact.dataStart, fact.dataStart + fact.size)));
  outChunks.push(makeWavChunk("data", buf.subarray(data.dataStart, data.dataStart + data.size)));

  const bodyLength = 4 + outChunks.reduce((sum, c) => sum + c.length, 0);
  if (bodyLength > 0xffffffff) return null;
  const header = Buffer.alloc(8);
  header.write("RIFF", 0, 4, "ascii");
  header.writeUInt32LE(bodyLength, 4);
  const wave = Buffer.from("WAVE", "ascii");
  return Buffer.concat([header, wave, ...outChunks]);
}

// ---------------------------------------------------------------------------
// OGG (Vorbis / Opus)
// ---------------------------------------------------------------------------

const OGG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let value = i << 24;
    for (let bit = 0; bit < 8; bit++) {
      value = (value & 0x80000000) !== 0
        ? ((value << 1) ^ 0x04c11db7) >>> 0
        : (value << 1) >>> 0;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function oggCrc(buf: Buffer): number {
  let crc = 0;
  for (let i = 0; i < buf.length; i++) {
    crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) ^ buf[i]) & 0xff]) >>> 0;
  }
  return crc >>> 0;
}

interface OggPage {
  offset: number;
  headerType: number;
  serial: number;
  sequence: number;
  segmentCount: number;
  payloadStart: number;
  payloadEnd: number;
  end: number;
}

interface OggPacket {
  data: Buffer;
  endPage: number;
  endSegment: number;
  complete: boolean;
}

function parseOggPages(buf: Buffer): OggPage[] | null {
  if (buf.length < 27) return null;
  const pages: OggPage[] = [];
  let totalSegments = 0;
  let offset = 0;
  while (offset < buf.length) {
    if (offset + 27 > buf.length) return null;
    if (buf.toString("ascii", offset, offset + 4) !== "OggS") return null;
    if (buf[offset + 4] !== 0) return null;
    const headerType = buf[offset + 5];
    const serial = readU32LE(buf, offset + 14);
    const sequence = readU32LE(buf, offset + 18);
    const segmentCount = buf[offset + 26];
    if (offset + 27 + segmentCount > buf.length) return null;
    let payloadLength = 0;
    for (let i = 0; i < segmentCount; i++) {
      payloadLength += buf[offset + 27 + i];
    }
    totalSegments += segmentCount;
    if (totalSegments > Math.max(MAX_OGG_SEGMENTS_BASE, Math.floor(buf.length / 4))) return null;
    const payloadStart = offset + 27 + segmentCount;
    const payloadEnd = payloadStart + payloadLength;
    if (payloadEnd > buf.length) return null;
    if (pages.length >= MAX_OGG_PAGES) return null;
    pages.push({ offset, headerType, serial, sequence, segmentCount, payloadStart, payloadEnd, end: payloadEnd });
    offset = payloadEnd;
  }
  if (pages.length === 0) return null;
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].serial !== pages[0].serial) return null;
    if (pages[i].sequence !== i) return null;
    if (i === 0) {
      if ((pages[i].headerType & 0x02) === 0) return null;
    } else if ((pages[i].headerType & 0x02) !== 0) {
      return null;
    }
  }
  return pages;
}

// ヘッダパケット（先頭4件）だけ実体化し、それ以降は数えるだけにする。
// 全パケットを Buffer.concat で実体化すると、極小パケット大量配置の
// 細工ファイルで入力の数百倍のヒープを確保させられるため。
function extractOggPackets(buf: Buffer, pages: OggPage[]): { packets: OggPacket[]; packetCount: number } {
  const packets: OggPacket[] = [];
  let packetCount = 0;
  let parts: Buffer[] = [];
  let partLength = 0;
  const materialize = () => packetCount < 4;
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const page = pages[pageIndex];
    let payloadOffset = page.payloadStart;
    for (let segmentIndex = 0; segmentIndex < page.segmentCount; segmentIndex++) {
      const segmentLength = buf[page.offset + 27 + segmentIndex];
      if (partLength === 0 && segmentLength === 0) {
        if (materialize()) packets.push({ data: Buffer.alloc(0), endPage: pageIndex, endSegment: segmentIndex, complete: true });
        packetCount++;
        continue;
      }
      if (materialize()) parts.push(buf.subarray(payloadOffset, payloadOffset + segmentLength));
      partLength += segmentLength;
      payloadOffset += segmentLength;
      if (segmentLength < 255) {
        if (materialize()) packets.push({ data: Buffer.concat(parts, partLength), endPage: pageIndex, endSegment: segmentIndex, complete: true });
        packetCount++;
        parts = [];
        partLength = 0;
      }
    }
  }
  if (partLength > 0) {
    const lastPage = pages.length - 1;
    const lastSegment = pages[lastPage].segmentCount - 1;
    if (materialize()) packets.push({ data: Buffer.concat(parts, partLength), endPage: lastPage, endSegment: lastSegment, complete: false });
    packetCount++;
  }
  return { packets, packetCount };
}

interface OggCodec {
  kind: "vorbis" | "opus";
  headerCount: number;
}

function detectOggCodec(packets: OggPacket[]): OggCodec | null {
  const first = packets[0];
  if (!first || !first.complete) return null;
  if (first.data.length >= 7 && first.data[0] === 0x01 && first.data.toString("ascii", 1, 7) === "vorbis") {
    return { kind: "vorbis", headerCount: 3 };
  }
  if (first.data.length >= 8 && first.data.toString("ascii", 0, 8) === "OpusHead") {
    return { kind: "opus", headerCount: 2 };
  }
  return null;
}

function parseVorbisComment(packet: Buffer): Buffer | null {
  if (packet.length < 7 || packet[0] !== 0x03 || packet.toString("ascii", 1, 7) !== "vorbis") return null;
  let offset = 7;
  if (offset + 4 > packet.length) return null;
  const vendorLength = readU32LE(packet, offset);
  offset += 4;
  if (vendorLength > packet.length - offset) return null;
  const vendor = packet.subarray(offset, offset + vendorLength);
  offset += vendorLength;
  if (offset + 4 > packet.length) return null;
  const commentCount = readU32LE(packet, offset);
  offset += 4;
  for (let i = 0; i < commentCount; i++) {
    if (offset + 4 > packet.length) return null;
    const commentLength = readU32LE(packet, offset);
    offset += 4;
    if (commentLength > packet.length - offset) return null;
    offset += commentLength;
  }
  if (offset >= packet.length || packet[offset] !== 0x01) return null;
  return Buffer.concat([
    Buffer.from([0x03]),
    Buffer.from("vorbis", "ascii"),
    writeU32LE(vendor.length),
    vendor,
    writeU32LE(0),
    Buffer.from([0x01]),
  ]);
}

function parseOpusTags(packet: Buffer): Buffer | null {
  if (packet.length < 8 || packet.toString("ascii", 0, 8) !== "OpusTags") return null;
  let offset = 8;
  if (offset + 4 > packet.length) return null;
  const vendorLength = readU32LE(packet, offset);
  offset += 4;
  if (vendorLength > packet.length - offset) return null;
  const vendor = packet.subarray(offset, offset + vendorLength);
  offset += vendorLength;
  if (offset + 4 > packet.length) return null;
  const commentCount = readU32LE(packet, offset);
  offset += 4;
  for (let i = 0; i < commentCount; i++) {
    if (offset + 4 > packet.length) return null;
    const commentLength = readU32LE(packet, offset);
    offset += 4;
    if (commentLength > packet.length - offset) return null;
    offset += commentLength;
  }
  return Buffer.concat([
    Buffer.from("OpusTags", "ascii"),
    writeU32LE(vendor.length),
    vendor,
    writeU32LE(0),
  ]);
}

function buildOggPage(packets: Buffer[], serial: number, sequence: number, headerType: number): Buffer | null {
  const lacing: number[] = [];
  let payloadLength = 0;
  for (const packet of packets) {
    payloadLength += packet.length;
    let remaining = packet.length;
    while (remaining >= 255) {
      lacing.push(255);
      remaining -= 255;
    }
    lacing.push(remaining);
  }
  if (lacing.length === 0 || lacing.length > 255 || payloadLength > 65025) return null;

  const headerLength = 27 + lacing.length;
  const out = Buffer.alloc(headerLength + payloadLength);
  out.write("OggS", 0, 4, "ascii");
  out[4] = 0;
  out[5] = headerType;
  out.writeBigUInt64LE(BigInt(0), 6);
  out.writeUInt32LE(serial >>> 0, 14);
  out.writeUInt32LE(sequence >>> 0, 18);
  out.writeUInt32LE(0, 22);
  out[26] = lacing.length;
  for (let i = 0; i < lacing.length; i++) out[27 + i] = lacing[i];
  let offset = headerLength;
  for (const packet of packets) {
    packet.copy(out, offset);
    offset += packet.length;
  }
  out.writeUInt32LE(oggCrc(out), 22);
  return out;
}

function copyOggPageWithSequence(buf: Buffer, page: OggPage, sequence: number): Buffer | null {
  if (!Number.isInteger(sequence) || sequence < 0 || sequence > 0xffffffff) return null;
  if (sequence === page.sequence) return buf.subarray(page.offset, page.end);
  const out = Buffer.from(buf.subarray(page.offset, page.end));
  out.writeUInt32LE(sequence, 18);
  out.writeUInt32LE(0, 22);
  out.writeUInt32LE(oggCrc(out), 22);
  return out;
}

function bigToSafeNumber(value: bigint): number | null {
  if (value < BigInt(0) || value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(value);
}

interface OggInfo extends AudioInfo {
  headerEndPage: number;
  codec: OggCodec;
  packets: OggPacket[];
  pages: OggPage[];
}

function inspectOggStructure(buf: Buffer): OggInfo | null {
  const pages = parseOggPages(buf);
  if (!pages) return null;
  const { packets, packetCount } = extractOggPackets(buf, pages);
  const codec = detectOggCodec(packets);
  if (!codec) return null;
  if (packetCount <= codec.headerCount) return null;
  for (let i = 0; i < codec.headerCount; i++) {
    if (!packets[i] || !packets[i].complete) return null;
  }
  const lastHeader = packets[codec.headerCount - 1];
  const id = packets[0].data;
  let sampleRate = 0;
  let channels = 0;
  let durationSeconds = 0;
  const lastGranuleValue = pages[pages.length - 1].offset + 6;
  const granule = buf.readBigUInt64LE(lastGranuleValue);

  if (codec.kind === "vorbis") {
    if (id.length < 30 || id[0] !== 0x01 || id.toString("ascii", 1, 7) !== "vorbis") return null;
    channels = id[11];
    sampleRate = readU32LE(id, 12);
    if (!isChannelsValid(channels) || !isSampleRateValid(sampleRate)) return null;
    const setup = packets[2].data;
    if (setup.length < 7 || setup[0] !== 0x05 || setup.toString("ascii", 1, 7) !== "vorbis") return null;
    if (!parseVorbisComment(packets[1].data)) return null;
    const granuleNumber = bigToSafeNumber(granule);
    if (granuleNumber === null || granuleNumber <= 0) return null;
    durationSeconds = granuleNumber / sampleRate;
  } else {
    if (id.length < 19 || id.toString("ascii", 0, 8) !== "OpusHead") return null;
    const version = id[8];
    channels = id[9];
    const preSkip = readU16LE(id, 10);
    const inputRate = readU32LE(id, 12);
    if (version > 15 || !isChannelsValid(channels) || !isSampleRateValid(inputRate)) return null;
    if (!parseOpusTags(packets[1].data)) return null;
    sampleRate = 48000;
    const granuleNumber = bigToSafeNumber(granule);
    if (granuleNumber === null || granuleNumber <= preSkip) return null;
    durationSeconds = (granuleNumber - preSkip) / 48000;
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
  return {
    format: "ogg",
    durationSeconds,
    sampleRate,
    channels,
    headerEndPage: lastHeader.endPage,
    codec,
    packets,
    pages,
  };
}

function inspectOgg(buf: Buffer): AudioInfo | null {
  const info = inspectOggStructure(buf);
  if (!info) return null;
  return {
    format: info.format,
    durationSeconds: info.durationSeconds,
    sampleRate: info.sampleRate,
    channels: info.channels,
  };
}

function stripOggMetadata(buf: Buffer): Buffer | null {
  const info = inspectOggStructure(buf);
  if (!info) return null;
  const { pages, packets, codec } = info;
  const lastHeader = packets[codec.headerCount - 1];
  if (packets[0].endPage !== 0) return null;
  if (packets[0].endSegment !== pages[0].segmentCount - 1) return null;
  if (lastHeader.endSegment !== pages[lastHeader.endPage].segmentCount - 1) return null;

  const newComment = codec.kind === "vorbis"
    ? parseVorbisComment(packets[1].data)
    : parseOpusTags(packets[1].data);
  if (!newComment) return null;

  const headerPackets: Buffer[] = [packets[0].data, newComment];
  for (let i = 2; i < codec.headerCount; i++) headerPackets.push(packets[i].data);
  const headerPage = buildOggPage(headerPackets.slice(1), pages[0].serial, 1, 0);
  if (!headerPage) return null;

  const out: Buffer[] = [buf.subarray(pages[0].offset, pages[0].end), headerPage];
  const sequenceDelta = 1 - info.headerEndPage;
  for (let pageIndex = info.headerEndPage + 1; pageIndex < pages.length; pageIndex++) {
    const copied = copyOggPageWithSequence(buf, pages[pageIndex], pages[pageIndex].sequence + sequenceDelta);
    if (!copied) return null;
    out.push(copied);
  }
  return Buffer.concat(out);
}

// ---------------------------------------------------------------------------
// 公開 API
// ---------------------------------------------------------------------------

export function inspectAudio(buf: Buffer, mimeType: string): AudioInfo | null {
  if (buf.length === 0) return null;
  if (mimeType === "audio/mpeg") return inspectMp3(buf);
  if (mimeType === "audio/wav") return inspectWav(buf);
  if (mimeType === "audio/ogg") return inspectOgg(buf);
  return null;
}

export function stripAudioMetadata(buf: Buffer, mimeType: string): Buffer | null {
  if (mimeType === "audio/mpeg") return stripMp3Metadata(buf);
  if (mimeType === "audio/wav") return stripWavMetadata(buf);
  if (mimeType === "audio/ogg") return stripOggMetadata(buf);
  return null;
}
