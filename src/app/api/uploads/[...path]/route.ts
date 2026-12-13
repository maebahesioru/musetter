import { NextRequest, NextResponse } from "next/server";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import path from "path";
import { Readable } from "stream";

/**
 * 実行時アップロードの配信。
 * public/ 配下はビルド時のスナップショットしか配信されない（next start）ため、
 * data/uploads に保存したファイルを /api/uploads/<type>/<file> で返す。
 * 旧URL（/uploads/...）互換のため public/uploads もフォールバックで探す。
 *
 * 音声・動画のシークは Range 必須（Safari/iOS は 206 が無いと再生できない）。
 * If-None-Match / If-Modified-Since にも対応し、304 で再取得を省く。
 */

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  wav: "audio/wav",
};

const CACHE_CONTROL = "public, max-age=0, must-revalidate";

function notFound() {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

function parseRange(
  header: string,
  size: number
): { start: number; end: number } | "invalid" | null {
  // 単一レンジのみ対応。複数レンジ・不正値は 200 全体にフォールバック。
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  let start: number;
  let end: number;
  if (match[1]) {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
  } else {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return "invalid";
  if (start > end || start >= size) return "invalid";
  return { start, end: Math.min(end, size - 1) };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;
  if (!segments || segments.length === 0) return notFound();

  // パストラバーサル対策（想定ファイル名のみ許可）
  const safe = segments.every((s) => /^[A-Za-z0-9._-]+$/.test(s) && s !== "." && s !== "..");
  if (!safe) return notFound();

  const roots = [
    path.join(process.cwd(), "data", "uploads"),
    path.join(process.cwd(), "public", "uploads"),
  ];

  for (const root of roots) {
    const filePath = path.join(root, ...segments);
    let info;
    try {
      info = await stat(filePath);
      if (!info.isFile()) continue;
    } catch {
      continue;
    }

    const ext = (segments[segments.length - 1].split(".").pop() || "").toLowerCase();
    const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const lastModified = info.mtime.toUTCString();
    const baseHeaders: Record<string, string> = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": CACHE_CONTROL,
      "Accept-Ranges": "bytes",
      ETag: etag,
      "Last-Modified": lastModified,
    };

    const ifNoneMatch = request.headers.get("if-none-match");
    if (ifNoneMatch) {
      const tags = ifNoneMatch.split(",").map((t) => t.trim().replace(/^W\//, ""));
      if (tags.includes(etag)) {
        return new NextResponse(null, { status: 304, headers: baseHeaders });
      }
    }
    const ifModifiedSince = request.headers.get("if-modified-since");
    if (!ifNoneMatch && ifModifiedSince) {
      const since = Date.parse(ifModifiedSince);
      if (Number.isFinite(since) && Math.floor(info.mtimeMs / 1000) * 1000 <= since) {
        return new NextResponse(null, { status: 304, headers: baseHeaders });
      }
    }

    const size = info.size;
    const rangeHeader = request.headers.get("range");
    const range = rangeHeader ? parseRange(rangeHeader, size) : null;

    if (range === "invalid") {
      return new NextResponse(null, {
        status: 416,
        headers: { ...baseHeaders, "Content-Range": `bytes */${size}` },
      });
    }

    const headers = { ...baseHeaders } as Record<string, string>;
    let status = 200;
    let start = 0;
    let end = size - 1;

    if (range) {
      status = 206;
      start = range.start;
      end = range.end;
      headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    }
    const length = size === 0 ? 0 : end - start + 1;
    headers["Content-Length"] = String(length);

    if (request.method === "HEAD" || length === 0) {
      return new NextResponse(null, { status, headers });
    }

    const stream = createReadStream(filePath, { start, end });
    return new NextResponse(Readable.toWeb(stream as Readable) as unknown as BodyInit, {
      status,
      headers,
    });
  }

  return notFound();
}
