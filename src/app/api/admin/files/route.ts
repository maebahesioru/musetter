import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { logAdminActivity } from "@/lib/adminActivityLog";

// 実行時アップロードは data/uploads、旧アップロードは public/uploads に保存される
const UPLOAD_TYPES = ["avatar", "header", "post", "message", "list", "ad"] as const;
type UploadType = (typeof UPLOAD_TYPES)[number];
const LEGACY_TYPES: UploadType[] = ["avatar", "header", "post"];

interface FileInfo {
  name: string;
  path: string;
  type: string;
  size: number;
  sizeFormatted: string;
  createdAt: string;
  url: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function getFilesRecursively(
  dir: string,
  baseDir: string,
  type: string,
  rootTag: string,
  urlPrefix: string
): FileInfo[] {
  const files: FileInfo[] = [];
  if (!fs.existsSync(dir)) return files;

  for (const item of fs.readdirSync(dir)) {
    if (item.startsWith(".")) continue;
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      files.push(...getFilesRecursively(fullPath, baseDir, type, rootTag, urlPrefix));
    } else {
      const relativePath = fullPath.replace(baseDir, "").replace(/\\/g, "/");
      files.push({
        name: item,
        path: `${rootTag}${relativePath}`,
        type,
        size: stat.size,
        sizeFormatted: formatBytes(stat.size),
        createdAt: stat.birthtime.toISOString(),
        url: `${urlPrefix}${relativePath}`,
      });
    }
  }

  return files;
}

// ファイル一覧取得
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "all";

    if (type !== "all" && !UPLOAD_TYPES.includes(type as UploadType)) {
      return NextResponse.json({ error: "Invalid type" }, { status: 400 });
    }

    const dataUploadsDir = path.join(process.cwd(), "data", "uploads");
    const legacyUploadsDir = path.join(process.cwd(), "public", "uploads");
    const targets = type === "all" ? UPLOAD_TYPES : [type as UploadType];

    const files: FileInfo[] = [];
    for (const t of targets) {
      files.push(
        ...getFilesRecursively(
          path.join(dataUploadsDir, t),
          dataUploadsDir,
          t,
          "data",
          "/api/uploads"
        )
      );
      if (LEGACY_TYPES.includes(t)) {
        files.push(
          ...getFilesRecursively(
            path.join(legacyUploadsDir, t),
            legacyUploadsDir,
            t,
            "public",
            "/uploads"
          )
        );
      }
    }

    const totalSize = files.reduce((sum, f) => sum + f.size, 0);
    files.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const byType: Record<string, number> = {};
    for (const t of UPLOAD_TYPES) {
      byType[t] = files.filter((f) => f.type === t).length;
    }

    return NextResponse.json({
      files,
      stats: {
        totalFiles: files.length,
        totalSize,
        totalSizeFormatted: formatBytes(totalSize),
        byType,
      },
    });
  } catch (error) {
    console.error("Get files error:", error);
    return NextResponse.json({ error: "Failed to get files" }, { status: 500 });
  }
}

// ファイル削除
export async function DELETE(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;

  try {
    const { searchParams } = new URL(request.url);
    const filePath = searchParams.get("path");

    if (!filePath) {
      return NextResponse.json({ error: "File path required" }, { status: 400 });
    }

    // パストラバーサル防止
    const normalizedPath = path.normalize(filePath).replace(/^(\.\.(\/|\\|$))+/, "");
    if (normalizedPath.includes("..")) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    const dataUploadsDir = path.join(process.cwd(), "data", "uploads");
    const legacyUploadsDir = path.join(process.cwd(), "public", "uploads");

    let rootDir = legacyUploadsDir;
    let relativePath = normalizedPath;
    if (normalizedPath.startsWith("data/")) {
      rootDir = dataUploadsDir;
      relativePath = normalizedPath.slice("data/".length);
    } else if (normalizedPath.startsWith("public/")) {
      rootDir = legacyUploadsDir;
      relativePath = normalizedPath.slice("public/".length);
    }

    const fullPath = path.resolve(rootDir, relativePath);
    if (!fullPath.startsWith(path.resolve(rootDir) + path.sep)) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    fs.unlinkSync(fullPath);
    await logAdminActivity("FILE_DELETE", "file", undefined, normalizedPath);

    return NextResponse.json({ success: true, message: "ファイルを削除しました" });
  } catch (error) {
    console.error("Delete file error:", error);
    return NextResponse.json({ error: "Failed to delete file" }, { status: 500 });
  }
}
