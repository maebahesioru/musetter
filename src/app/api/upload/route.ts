import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir, statfs } from "fs/promises";
import path from "path";
import { existsSync } from "fs";
import crypto from "crypto";
import { acquireKeyedLock } from "@/lib/locks";

// 許可されたアップロードタイプ
const ALLOWED_TYPES = ["avatar", "header", "post", "message", "list", "ad"] as const;
type UploadType = (typeof ALLOWED_TYPES)[number];

// 許可されたMIMEタイプと拡張子（画像と動画）
const ALLOWED_MIME_TYPES: Record<string, string> = {
  // 画像
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  // 動画
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-msvideo": "avi",
  // 音声
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

// CSRF検証をインポート
import { requireCSRF } from "@/lib/middleware/auth";
import { readFormDataLimited } from "@/lib/middleware/readBodyLimited";
import { inspectImage, stripImageMetadata, MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE } from "@/lib/imageInspect";
import { inspectVideo, stripVideoMetadata, MAX_VIDEO_SIDE } from "@/lib/videoInspect";
import { inspectAudio, stripAudioMetadata, MAX_AUDIO_DURATION_SECONDS } from "@/lib/audioInspect";

// マジックバイトによるファイルタイプ検証（強化版）
function detectFileType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // GIF: 47 49 46 38 (GIF87a or GIF89a)
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return "image/gif";
  }
  // WebP: 52 49 46 46 ... 57 45 42 50
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  // MP4/MOV: ftyp at offset 4 (various brands)
  if (
    buffer.length > 12 &&
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    // Check brand: isom, mp41, mp42, M4V, qt (QuickTime)
    const brand = buffer.slice(8, 12).toString("ascii");
    if (["isom", "mp41", "mp42", "M4V ", "avc1", "iso2"].includes(brand)) {
      return "video/mp4";
    }
    if (brand === "qt  " || brand === "moov") {
      return "video/quicktime";
    }
    // Default to mp4 for other ftyp brands
    return "video/mp4";
  }
  // WebM/MKV: 1A 45 DF A3 (EBML header)
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return "video/webm";
  }
  // AVI: 52 49 46 46 ... 41 56 49 20 (RIFF...AVI )
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x41 &&
    buffer[9] === 0x56 &&
    buffer[10] === 0x49 &&
    buffer[11] === 0x20
  ) {
    return "video/x-msvideo";
  }
  // MP3: FF FB, FF F3, FF F2 or ID3 tag
  if (
    (buffer[0] === 0xff && (buffer[1] === 0xfb || buffer[1] === 0xf3 || buffer[1] === 0xf2)) ||
    (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) // ID3
  ) {
    return "audio/mpeg";
  }
  // WAV: 52 49 46 46 ... 57 41 56 45 (RIFF...WAVE)
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x41 &&
    buffer[10] === 0x56 &&
    buffer[11] === 0x45
  ) {
    return "audio/wav";
  }
  // OGG: 4F 67 67 53 (OggS)
  if (
    buffer[0] === 0x4f &&
    buffer[1] === 0x67 &&
    buffer[2] === 0x67 &&
    buffer[3] === 0x53
  ) {
    return "audio/ogg";
  }
  return null;
}

// アップロードレート制限用のストア
const uploadRateLimit = new Map<number, { count: number; resetTime: number }>();
// multipart 全体の上限（動画50MB + 境界・ヘッダー余裕）
const MAX_UPLOAD_BODY_BYTES = 55 * 1024 * 1024;
// 1ユーザーあたりの累積保存量の上限（1アカウントでディスクを埋め尽くすDoSを防ぐ）
const MAX_USER_UPLOAD_BYTES = Math.max(1, Number(process.env.SIK_MAX_USER_UPLOAD_BYTES) || 500 * 1024 * 1024);
const MAX_USER_UPLOAD_MB = Math.floor(MAX_USER_UPLOAD_BYTES / (1024 * 1024));
// 空き容量がこれ未満になったら新規保存を止める（DB書き込みごと失敗するのを防ぐ）
const MIN_FREE_DISK_BYTES = 512 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const { verifyAccessToken } = await import("@/lib/middleware/auth");
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // アップロードレート制限（1時間に50ファイルまで）
    const now = Date.now();
    const userLimit = uploadRateLimit.get(authUser.userId);
    if (userLimit && now < userLimit.resetTime) {
      if (userLimit.count >= 50) {
        return NextResponse.json(
          { error: "アップロード数が上限に達しました。しばらく待ってから再試行してください。" },
          { status: 429 }
        );
      }
      userLimit.count++;
    } else {
      uploadRateLimit.set(authUser.userId, { count: 1, resetTime: now + 60 * 60 * 1000 });
    }

    const contentLength = request.headers.get("content-length");
    if (contentLength) {
      const bodyBytes = Number(contentLength);
      if (!Number.isFinite(bodyBytes) || bodyBytes < 0) {
        return NextResponse.json({ error: "Invalid Content-Length" }, { status: 400 });
      }
      if (bodyBytes > MAX_UPLOAD_BODY_BYTES) {
        return NextResponse.json({ error: "File is too large" }, { status: 413 });
      }
    }

    let formData: FormData;
    try {
      const limitedForm = await readFormDataLimited(request, MAX_UPLOAD_BODY_BYTES);
      if (!limitedForm) {
        return NextResponse.json({ error: "File is too large" }, { status: 413 });
      }
      formData = limitedForm;
    } catch {
      return NextResponse.json(
        { error: "multipart/form-data でファイルを送信してください" },
        { status: 400 }
      );
    }
    const file = formData.get("file") as File;
    const type = formData.get("type") as string;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // アップロードタイプの検証
    if (!type || !ALLOWED_TYPES.includes(type as UploadType)) {
      return NextResponse.json(
        { error: "Invalid upload type" },
        { status: 400 }
      );
    }

    // ファイルサイズチェック（動画・音声は50MB、画像は5MB）
    const isVideo = file.type.startsWith("video/");
    const isAudio = file.type.startsWith("audio/");
    const isMedia = isVideo || isAudio;
    const maxSize = isMedia ? 50 * 1024 * 1024 : 5 * 1024 * 1024;
    
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: `File size must be less than ${isMedia ? "50MB" : "5MB"}` },
        { status: 400 }
      );
    }

    // MIMEタイプの初期チェック
    if (!ALLOWED_MIME_TYPES[file.type]) {
      return NextResponse.json(
        { error: "File must be a valid image, video, or audio file" },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // マジックバイトによる実際のファイルタイプ検証
    const detected = detectFileType(buffer);
    let detectedType = file.type;
    
    if (file.type.startsWith("image/")) {
      // 画像として申告されたファイルは、マジックバイトでも画像であることを必須にする
      // （動画・音声のマジックバイトを画像フォルダに保存させない）
      if (!detected || !detected.startsWith("image/") || !ALLOWED_MIME_TYPES[detected]) {
        return NextResponse.json(
          { error: "Invalid file content. File must be a valid image." },
          { status: 400 }
        );
      }
      detectedType = detected;
    } else if (file.type.startsWith("video/") || file.type.startsWith("audio/")) {
      // 動画・音声もマジックバイトで必ず検証する（判定できないバイト列は保存しない）
      if (!detected) {
        return NextResponse.json(
          { error: "Invalid file content. File must be a valid video or audio file." },
          { status: 400 }
        );
      }
      if (detected !== file.type) {
        // 検出されたタイプが許可リストにあり、同じカテゴリなら許可
        const isSameCategory =
          (file.type.startsWith("video/") && detected.startsWith("video/")) ||
          (file.type.startsWith("audio/") && detected.startsWith("audio/"));
        if (!isSameCategory || !ALLOWED_MIME_TYPES[detected]) {
          return NextResponse.json(
            { error: "Invalid file content. File type mismatch." },
            { status: 400 }
          );
        }
        detectedType = detected;
      }
    }

    // 画像は寸法を検査し、過大な解像度（デコード爆弾）を拒否する
    let outBuffer: Buffer = buffer;
    if (detectedType.startsWith("image/")) {
      const info = inspectImage(buffer);
      if (!info || info.width < 1 || info.height < 1) {
        return NextResponse.json(
          { error: "画像を読み取れませんでした。ファイルが破損している可能性があります。" },
          { status: 400 }
        );
      }
      if (
        info.width > MAX_IMAGE_SIDE ||
        info.height > MAX_IMAGE_SIDE ||
        info.width * info.height > MAX_IMAGE_PIXELS
      ) {
        return NextResponse.json(
          {
            error: "画像の解像度が大きすぎます（上限: 一辺10000px・3000万画素）。縮小してからアップロードしてください。",
          },
          { status: 400 }
        );
      }
      // 位置情報（EXIF GPS）・XMP・テキストチャンクを除去してから保存する
      outBuffer = stripImageMetadata(buffer, detectedType);
    }

    // 動画は moov/tkhd の寸法を検査し、巨大解像度のデコード爆弾を拒否する
    if (detectedType.startsWith("video/")) {
      const vinfo = inspectVideo(buffer, detectedType);
      if (vinfo && (vinfo.width > MAX_VIDEO_SIDE || vinfo.height > MAX_VIDEO_SIDE)) {
        return NextResponse.json(
          { error: "動画の解像度が大きすぎます（上限: 一辺8192px）。縮小してからアップロードしてください。" },
          { status: 400 }
        );
      }
      // MP4/MOV の udta/meta（©xyz の GPS・端末名）を除去してから保存する
      outBuffer = stripVideoMetadata(buffer, detectedType);
    }
    // 音声はコンテナを解析して長さ・サンプルレートを検査し、タグ（ID3/APE/LIST等）を除去する
    if (detectedType.startsWith("audio/")) {
      const ainfo = inspectAudio(buffer, detectedType);
      if (!ainfo) {
        return NextResponse.json(
          { error: "音声を読み取れませんでした。ファイルが破損している可能性があります。" },
          { status: 400 }
        );
      }
      if (ainfo.durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
        return NextResponse.json(
          { error: "音声が長すぎます（上限: 6時間）。分割してからアップロードしてください。" },
          { status: 400 }
        );
      }
      const strippedAudio = stripAudioMetadata(buffer, detectedType);
      if (!strippedAudio) {
        return NextResponse.json(
          { error: "音声を読み取れませんでした。ファイルが破損している可能性があります。" },
          { status: 400 }
        );
      }
      outBuffer = strippedAudio;
    }
    const releaseUploadLock = await acquireKeyedLock("upload:" + authUser.userId);
    try {
      // ユーザーごとの累積保存量クォータ（1アカウントでディスクを埋め尽くすDoSを防ぐ）
      const { getDb, saveDb } = await import("@/lib/db");
      const db = await getDb();
      const usageRows = db.exec(
        "SELECT COALESCE(SUM(bytes), 0) FROM upload_files WHERE user_id = ?",
        [authUser.userId]
      );
      const usedBytes =
        usageRows.length > 0 && usageRows[0].values.length > 0 ? Number(usageRows[0].values[0][0]) : 0;
      if (usedBytes + outBuffer.length > MAX_USER_UPLOAD_BYTES) {
        return NextResponse.json(
          {
            error:
              "アップロードの保存容量が上限に達しました（上限: " +
              MAX_USER_UPLOAD_MB +
              "MB）。不要なファイルを削除してから再試行してください。",
          },
          { status: 413 }
        );
      }
      // ディスク残量が逼迫しているときは新規保存を止める。
      // 保存先ボリューム(data/uploads)を測る。cwd を測るとコンテナの overlay FS を見てしまい、
      // 実際に書き込むボリュームの残量と食い違う（満杯でも通過し、空でも 507 になり得る）。
      const uploadRoot = path.join(process.cwd(), "data", "uploads");
      try {
        if (!existsSync(uploadRoot)) {
          await mkdir(uploadRoot, { recursive: true });
        }
        const st = await statfs(uploadRoot);
        const freeBytes = Number(st.bavail) * Number(st.bsize);
        if (freeBytes < MIN_FREE_DISK_BYTES) {
          return NextResponse.json(
            { error: "ストレージの空き容量が不足しています。しばらく待ってから再試行してください。" },
            { status: 507 }
          );
        }
      } catch {
        // statfs が使えない環境ではチェックを省略する
      }

      // 安全なファイル名を生成（ランダムなハッシュを使用）
      const randomBytes = crypto.randomBytes(16).toString("hex");
      const ext = ALLOWED_MIME_TYPES[detectedType];
      const fileName = `${Date.now()}-${randomBytes}.${ext}`;

      // アップロードディレクトリを作成（パストラバーサル対策済み）
      // public/ 配下は next start が起動時に読み込んだファイルしか配信しないため、
      // 実行時に追加したファイルは 404 になる。永続ボリューム(data)に保存し、
      // /api/uploads/... のルートハンドラ経由で配信する。
      const safeType = type as UploadType;
      const uploadDir = path.join(process.cwd(), "data", "uploads", safeType);
      if (!existsSync(uploadDir)) {
        await mkdir(uploadDir, { recursive: true });
      }

      const filePath = path.join(uploadDir, fileName);

      // ファイルを保存
      await writeFile(filePath, outBuffer);

      // 保存量クォータの台帳に記録する（実ファイルと同時に更新）
      db.run(
        "INSERT INTO upload_files (path, user_id, bytes) VALUES (?, ?, ?) " +
          "ON CONFLICT(path) DO UPDATE SET user_id = excluded.user_id, bytes = excluded.bytes",
        [safeType + "/" + fileName, authUser.userId, outBuffer.length]
      );
      await saveDb();

      // 公開URLを返す
      const url = `/api/uploads/${safeType}/${fileName}`;
    
      console.log("Upload successful:", url);

      return NextResponse.json({ success: true, url });
    } finally {
      releaseUploadLock();
    }
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
