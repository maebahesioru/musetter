import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import { NextRequest, NextResponse } from "next/server";

import { apiError } from "@/lib/apiResponse";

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
const rangeOf = (header: string | null, size: number) => {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const tail = Number(m[2]),
    start = m[1] ? Number(m[1]) : Math.max(0, size - tail),
    end = m[1] && m[2] ? tail : size - 1;
  return [start, end, tail].every(Number.isSafeInteger) &&
    (m[1] || tail) &&
    start <= end &&
    start < size
    ? [start, Math.min(end, size - 1)]
    : [];
};

export const GET = async (r: NextRequest, { params }: { params: Promise<{ path: string[] }> }) => {
  const { path: parts } = await params;
  if (!parts?.length || !parts.every((s) => /^[A-Za-z0-9._-]+$/.test(s) && !/^\.\.?$/.test(s)))
    return apiError("Not found", 404);
  const files = await Promise.all(
      [
        path.join(process.cwd(), "data", "uploads"),
        path.join(process.cwd(), "public", "uploads"),
      ].map(async (root) => {
        const file = path.join(root, ...parts);
        return { file, info: await stat(file).catch(() => null) };
      }),
    ),
    { file, info } = files.find((f) => f.info?.isFile()) ?? {};
  if (!file || !info) return apiError("Not found", 404);
  const { size, mtimeMs } = info,
    etag = `"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`,
    headers: Record<string, string> = {
      "Content-Type":
        MIME[parts[parts.length - 1].split(".").pop()!.toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      // Upload names are unique (timestamp + 128-bit random) and never
      // overwritten, so clients can cache them forever instead of paying a
      // revalidation round trip for every icon on every page view.
      "Cache-Control": "public, max-age=31536000, immutable",
      "Accept-Ranges": "bytes",
      ETag: etag,
      "Last-Modified": info.mtime.toUTCString(),
    },
    get = (k: string) => r.headers.get(k),
    tags = get("if-none-match"),
    range = rangeOf(get("range"), size);
  if (
    tags
      ? tags.split(",").some((t) => t.trim().replace(/^W\//, "") === etag)
      : Math.floor(mtimeMs / 1000) * 1000 <= Date.parse(get("if-modified-since") ?? "")
  )
    return new NextResponse(null, { status: 304, headers });
  if (range && !range.length)
    return new NextResponse(null, {
      status: 416,
      headers: { ...headers, "Content-Range": `bytes */${size}` },
    });
  const [start, end] = range ?? [0, size - 1],
    length = end - start + 1,
    status = range ? 206 : 200;
  if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  headers["Content-Length"] = String(length);
  return new NextResponse(
    r.method === "HEAD" || !length
      ? null
      : (Readable.toWeb(createReadStream(file, { start, end })) as unknown as BodyInit),
    { status, headers },
  );
};
