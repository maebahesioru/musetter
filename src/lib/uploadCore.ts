import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { readFormDataLimited } from "./body";
import { cleanMedia } from "./media";
import { apiError, fail, guard, need, run, saveDb, val } from "./route";

export const UPLOAD_TYPES = ["avatar", "header", "post", "message", "list", "ad"];
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-msvideo": "avi",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};
const MAGIC: [RegExp, string][] = [
  [/^\xff\xd8\xff/, "image/jpeg"],
  [/^\x89PNG\r\n\cZ\n/, "image/png"],
  [/^GIF8[79]a/, "image/gif"],
  [/^RIFF[^]{4}WEBP/, "image/webp"],
  [/^[^]{4}ftyp(qt {2}|moov)[^]/, "video/quicktime"],
  [/^[^]{4}ftyp[^]{5}/, "video/mp4"],
  [/^\cZE\xdf\xa3/, "video/webm"],
  [/^RIFF[^]{4}AVI /, "video/x-msvideo"],
  [/^(\xff[\xfb\xf3\xf2]|ID3)/, "audio/mpeg"],
  [/^RIFF[^]{4}WAVE/, "audio/wav"],
  [/^OggS/, "audio/ogg"],
];
const MB = 1024 * 1024,
  MAX_BODY = 55 * MB,
  MAX_USER = Math.max(1, Number(process.env.SIK_MAX_USER_UPLOAD_BYTES) || 500 * MB);

// Avatars render at 20-48px but were stored and served at full size (up to
// 5MB / 10000px), so a timeline downloaded megabytes of icons. Shrink avatar
// uploads to at most 256px WebP. Returns null (keep the original bytes)
// whenever the image is already small or cannot be decoded, so optimization
// never breaks an upload.
const AVATAR_MAX = 256;
export const optimizeAvatar = async (buf: Buffer): Promise<Buffer | null> => {
  try {
    const sharp = (await import("sharp")).default,
      img = sharp(buf, { animated: true }),
      meta = await img.metadata();
    if (!meta.width || !meta.height) return null;
    if (meta.width <= AVATAR_MAX && meta.height <= AVATAR_MAX && buf.length <= 100 * 1024)
      return null;
    const out = await img
      .resize(AVATAR_MAX, AVATAR_MAX, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    return out.length < buf.length ? out : null;
  } catch {
    return null;
  }
};
const used = new Map<number, { count: number; reset: number }>();

export const handleUpload = (r: Request, u: number, recheck?: () => unknown) =>
  guard(
    async () => {
      const now = Date.now(),
        quota = used.get(u),
        length = r.headers.get("content-length");
      if (quota && now < quota.reset) {
        need(
          quota.count < 50,
          "アップロード数が上限に達しました。しばらく待ってから再試行してください。",
          429,
        );
        quota.count++;
      } else used.set(u, { count: 1, reset: now + 3600000 });
      if (length) {
        need(Number(length) >= 0 && Number(length) < Infinity, "Invalid Content-Length");
        need(Number(length) <= MAX_BODY, "File is too large", 413);
      }
      const form =
          (await readFormDataLimited(r, MAX_BODY).catch(() =>
            fail("multipart/form-data でファイルを送信してください"),
          )) ?? fail("File is too large", 413),
        file = form.get("file") as File,
        type = form.get("type") as string;
      need(file, "No file provided");
      need(UPLOAD_TYPES.includes(type), "Invalid upload type");
      const media = file.type.startsWith("video/") || file.type.startsWith("audio/"),
        size = media ? 50 : 5;
      need(file.size <= size * MB, `File size must be less than ${size}MB`);
      need(Object.hasOwn(EXT, file.type), "File must be a valid image, video, or audio file");
      const buffer = Buffer.from(await file.arrayBuffer());
      recheck?.();
      const head = buffer.toString("latin1", 0, 13),
        real = (head.length > 11 && MAGIC.find(([m]) => m.test(head))?.[1]) || "",
        kind = real.slice(0, 5);
      need(
        media ? real : kind === "image",
        `Invalid file content. File must be a valid ${media ? "video or audio file" : "image"}.`,
      );
      need(file.type.startsWith(kind), "Invalid file content. File type mismatch.");
      let out = cleanMedia(buffer, real),
        ext = EXT[real];
      if (type === "avatar" && kind === "image") {
        const opt = await optimizeAvatar(out);
        if (opt) {
          out = opt;
          ext = "webp";
        }
      }
      need(
        val("SELECT COALESCE(SUM(bytes), 0) FROM upload_files WHERE user_id = ?", u) + out.length <=
          MAX_USER,
        `アップロードの保存容量が上限に達しました（上限: ${Math.floor(MAX_USER / MB)}MB）。不要なファイルを削除してから再試行してください。`,
        413,
      );
      const dir = path.join(process.cwd(), "data", "uploads", type),
        name = `${now}-${randomBytes(16).toString("hex")}.${ext}`;
      let free = Infinity;
      fs.mkdirSync(dir, { recursive: true });
      try {
        const s = fs.statfsSync(dir);
        free = s.bavail * s.bsize;
      } catch {}
      need(
        free >= 512 * MB,
        "ストレージの空き容量が不足しています。しばらく待ってから再試行してください。",
        507,
      );
      fs.writeFileSync(path.join(dir, name), out);
      run(
        "INSERT INTO upload_files (path, user_id, bytes) VALUES (?, ?, ?)",
        type + "/" + name,
        u,
        out.length,
      );
      saveDb();
      const url = `/api/uploads/${type}/${name}`;
      console.log("Upload successful:", url);
      return { success: true, url };
    },
    apiError,
    (e) => {
      console.error("Upload error:", e);
      return apiError("Internal server error", 500);
    },
  );
