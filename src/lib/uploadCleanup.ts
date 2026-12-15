import path from "path";
import { existsSync } from "fs";
import { unlink } from "fs/promises";
import type { Database } from "sql.js";

// アップロード画像の実ファイルを、他のどこからも参照されていない場合だけ削除する。
// 投稿削除・アバター変更で data/uploads 配下にファイルが残り続けるのを防ぐ。

const URL_PREFIXES = ["/api/uploads/", "/uploads/"];

// 内部アップロードURLを実パスへ解決する（外部URL・パストラバーサルは null）
// 旧URL（/uploads/...）は public/uploads にも存在し得るため、両方のルートを探索する。
export interface ResolvedUploadPath {
  absolutePath: string;
  rel: string;
  root: "data" | "public";
  /** upload_files 台帳（data/uploads 専用）の対象か */
  ledger: boolean;
}

export function resolveUploadPath(imageUrl: string | null | undefined): ResolvedUploadPath | null {
  if (!imageUrl) return null;
  let relative: string | null = null;
  for (const prefix of URL_PREFIXES) {
    if (imageUrl.startsWith(prefix)) {
      relative = imageUrl.slice(prefix.length);
      break;
    }
  }
  if (!relative) return null;
  const dataRoot = path.resolve(process.cwd(), "data", "uploads");
  const publicRoot = path.resolve(process.cwd(), "public", "uploads");
  // 新しいURLは data を優先し、旧URLは public を優先する。
  const candidates: Array<{ root: string; kind: "data" | "public" }> = imageUrl.startsWith("/uploads/")
    ? [{ root: publicRoot, kind: "public" }, { root: dataRoot, kind: "data" }]
    : [{ root: dataRoot, kind: "data" }, { root: publicRoot, kind: "public" }];
  const rel = relative.split(path.sep).join("/");
  let fallback: ResolvedUploadPath | null = null;
  for (const candidate of candidates) {
    const target = path.resolve(candidate.root, relative);
    if (target !== candidate.root && !target.startsWith(candidate.root + path.sep)) return null;
    const resolved: ResolvedUploadPath = {
      absolutePath: target,
      rel,
      root: candidate.kind,
      ledger: candidate.kind === "data",
    };
    if (existsSync(target)) return resolved;
    if (!fallback) fallback = resolved;
  }
  return fallback;
}

// URL の表記ゆれ（/uploads/ と /api/uploads/）を同一視して参照を探す
function urlVariants(imageUrl: string): string[] {
  const bare = imageUrl.replace(/^\/api\/uploads\//, "").replace(/^\/uploads\//, "");
  return Array.from(new Set([imageUrl, "/api/uploads/" + bare, "/uploads/" + bare]));
}

const REFERENCE_COLUMNS: Array<[string, string]> = [
  ["posts", "image_url"],
  ["comments", "image_url"],
  ["comment_replies", "image_url"],
  ["drafts", "image_url"],
  ["users", "avatar_url"],
  ["users", "header_url"],
  ["messages", "image_url"],
  ["conversations", "group_avatar_url"],
  ["lists", "cover_image_url"],
  ["ads", "image_url"],
];

export function isUploadReferenced(db: Database, imageUrl: string): boolean {
  for (const [table, column] of REFERENCE_COLUMNS) {
    for (const variant of urlVariants(imageUrl)) {
      // image_url は複数メディアをカンマ連結で持つため、単体一致だけでなく
      // カンマ区切りの要素としての一致も参照とみなす（LIKE の %/_ はエスケープ）。
      const escaped = variant.replace(/[\\%_]/g, (c) => "\\" + c);
      try {
        const result = db.exec(
          "SELECT 1 FROM " + table + " WHERE " + column + " = ?" +
          " OR " + column + " LIKE ? ESCAPE '\\'" +
          " OR " + column + " LIKE ? ESCAPE '\\'" +
          " OR " + column + " LIKE ? ESCAPE '\\' LIMIT 1",
          [variant, escaped + ",%", "%," + escaped, "%," + escaped + ",%"]
        );
        if (result.length > 0 && result[0].values.length > 0) return true;
      } catch {
        // テーブルやカラムが無い環境では無視する
      }
    }
  }
  return false;
}

// 参照が無ければ実ファイルを削除する。削除したら true。
export async function deleteUploadIfUnused(
  db: Database,
  imageUrl: string | null | undefined
): Promise<boolean> {
  if (!imageUrl || typeof imageUrl !== "string") return false;
  const resolved = resolveUploadPath(imageUrl);
  if (!resolved) return false;
  if (isUploadReferenced(db, imageUrl)) return false;
  const existed = existsSync(resolved.absolutePath);
  let removed = false;
  try {
    await unlink(resolved.absolutePath);
    removed = true;
  } catch {
    removed = false;
  }
  // 実ファイルが消えたら台帳からも外し、保存量クォータを戻す。
  // public/uploads の旧ファイルは台帳（data/uploads 専用）の対象外なので触らない。
  try {
    if (resolved.ledger && (removed || !existed)) {
      db.run("DELETE FROM upload_files WHERE path = ?", [resolved.rel]);
      const { saveDb } = await import("@/lib/db");
      await saveDb();
    }
  } catch {
    // 台帳テーブルが無い環境では無視する
  }
  return removed;
}

// 退会・管理削除の前に、そのユーザーが保有するアップロードURLを集めておく。
// purgeUserData が posts / drafts / messages の行を消した後では参照を辿れなくなるため。
export function collectUserUploadUrls(db: Database, userId: number): string[] {
  const urls = new Set<string>();
  // 自分の行に加え、自分の投稿にぶら下がって一緒に消える他者のコメント画像も集める
  // （台帳の所有者が他人でも、参照が消えるなら実ファイルも片付ける対象になる）。
  const selects: Array<[string, unknown[]]> = [
    ["SELECT image_url FROM posts WHERE user_id = ?", [userId]],
    ["SELECT image_url FROM comments WHERE user_id = ? OR post_id IN (SELECT id FROM posts WHERE user_id = ?)", [userId, userId]],
    ["SELECT image_url FROM comment_replies WHERE user_id = ? OR comment_id IN (SELECT id FROM comments WHERE user_id = ? OR post_id IN (SELECT id FROM posts WHERE user_id = ?))", [userId, userId, userId]],
    ["SELECT image_url FROM drafts WHERE user_id = ?", [userId]],
    ["SELECT image_url FROM messages WHERE sender_id = ?", [userId]],
    ["SELECT avatar_url FROM users WHERE id = ?", [userId]],
    ["SELECT header_url FROM users WHERE id = ?", [userId]],
    ["SELECT cover_image_url FROM lists WHERE user_id = ?", [userId]],
    ["SELECT image_url FROM ads WHERE user_id = ?", [userId]],
    ["SELECT group_avatar_url FROM conversations WHERE id IN (SELECT conversation_id FROM conversation_participants WHERE user_id = ?)", [userId]],
  ];
  for (const [sql, params] of selects) {
    try {
      const rows = db.exec(sql, params as never[]);
      if (rows.length === 0) continue;
      for (const v of rows[0].values) {
        const url = v[0];
        if (typeof url !== "string" || !url) continue;
        // 複数メディアはカンマ連結なので要素ごとに集める
        for (const part of url.split(",")) {
          const trimmed = part.trim();
          if (trimmed) urls.add(trimmed);
        }
      }
    } catch { /* テーブルやカラムが無い環境では無視する */ }
  }
  // 台帳に残っている実ファイル（参照列を持たない種類も含む）
  try {
    const rows = db.exec("SELECT path FROM upload_files WHERE user_id = ?", [userId]);
    if (rows.length > 0) {
      for (const v of rows[0].values) {
        const rel = String(v[0] ?? "");
        if (rel) urls.add("/api/uploads/" + rel);
      }
    }
  } catch { /* noop */ }
  return [...urls];
}

// 退会・管理削除の後始末。ユーザー行を消した後に呼ぶ（参照が消えているので実ファイルを消せる）。
// 実ファイルが既に無い台帳行も落として、保存量クォータを確実に戻す。
export async function purgeUserUploads(
  db: Database,
  userId: number,
  urls: string[] = []
): Promise<number> {
  let removed = 0;
  for (const url of new Set(urls)) {
    try {
      if (await deleteUploadIfUnused(db, url)) removed += 1;
    } catch { /* noop */ }
  }
  try {
    db.run("DELETE FROM upload_files WHERE user_id = ?", [userId]);
    const { saveDb } = await import("@/lib/db");
    await saveDb();
  } catch { /* noop */ }
  return removed;
}
