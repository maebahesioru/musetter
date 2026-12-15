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

// 保存されたURLの表記ゆれを、内部アップロードの相対パスへ正規化する。
// 絶対URL（https://…/api/uploads/…）・クエリ/フラグメント付き・
// パーセント符号化された表記でも同じ実ファイルを指せるようにする。
export function normalizeUploadRel(imageUrl: string | null | undefined): string | null {
  if (!imageUrl || typeof imageUrl !== "string") return null;
  let urlPath = imageUrl.trim();
  if (/^https?:\/\//i.test(urlPath)) {
    try { urlPath = new URL(urlPath).pathname; } catch { return null; }
  }
  urlPath = urlPath.split(/[?#]/)[0];
  let relative: string | null = null;
  for (const prefix of URL_PREFIXES) {
    if (urlPath.startsWith(prefix)) {
      relative = urlPath.slice(prefix.length);
      break;
    }
  }
  if (!relative) return null;
  try { relative = decodeURIComponent(relative); } catch { /* 符号化でなければそのまま */ }
  if (!relative || relative.includes("\\") || relative.includes("\0")) return null;
  const rel = relative.split("/").filter((s) => s && s !== ".").join("/");
  if (!rel || rel.split("/").some((s) => s === "..")) return null;
  return rel;
}

export function resolveUploadPaths(imageUrl: string | null | undefined): ResolvedUploadPath[] {
  const rel = normalizeUploadRel(imageUrl);
  if (!rel) return [];
  const roots: Array<{ root: string; kind: "data" | "public" }> = [
    { root: path.resolve(process.cwd(), "data", "uploads"), kind: "data" },
    { root: path.resolve(process.cwd(), "public", "uploads"), kind: "public" },
  ];
  const resolved: ResolvedUploadPath[] = [];
  for (const candidate of roots) {
    const target = path.resolve(candidate.root, rel);
    if (target !== candidate.root && !target.startsWith(candidate.root + path.sep)) return [];
    resolved.push({
      absolutePath: target,
      rel,
      root: candidate.kind,
      ledger: candidate.kind === "data",
    });
  }
  return resolved;
}

export function resolveUploadPath(imageUrl: string | null | undefined): ResolvedUploadPath | null {
  const all = resolveUploadPaths(imageUrl);
  if (all.length === 0) return null;
  // 旧URL（/uploads/...）は public を優先し、新しいURLは data を優先する。
  const ordered = typeof imageUrl === "string" && imageUrl.trim().startsWith("/uploads/")
    ? [...all].reverse()
    : all;
  return ordered.find((r) => existsSync(r.absolutePath)) ?? ordered[0];
}

// URL の表記ゆれ（/uploads/ と /api/uploads/、絶対URL、符号化）を同一視して参照を探す
function urlVariants(imageUrl: string): string[] {
  const bare = normalizeUploadRel(imageUrl);
  if (!bare) return [imageUrl];
  const encoded = bare.split("/").map(encodeURIComponent).join("/");
  return Array.from(new Set([
    imageUrl,
    "/api/uploads/" + bare,
    "/uploads/" + bare,
    "/api/uploads/" + encoded,
    "/uploads/" + encoded,
  ]));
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
          " OR " + column + " LIKE ? ESCAPE '\\'" +
          // 絶対URL・クエリ付きで保存された参照（…/api/uploads/…?v=1）も拾う
          " OR " + column + " LIKE ? ESCAPE '\\'" +
          " OR " + column + " LIKE ? ESCAPE '\\' LIMIT 1",
          [variant, escaped + ",%", "%," + escaped, "%," + escaped + ",%",
           "%" + escaped, "%" + escaped + "?%"]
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
  const all = resolveUploadPaths(imageUrl);
  if (all.length === 0) return false;
  if (isUploadReferenced(db, imageUrl)) return false;
  // data/uploads と public/uploads の両方に同じ相対パスの実ファイルが
  // あり得る。配信は両方をフォールバックで探すため、片方だけ消すと
  // もう片方が残って配信され続ける。参照が無いなら両方消す。
  let removed = false;
  let dataGone = false;
  for (const resolved of all) {
    const existed = existsSync(resolved.absolutePath);
    try {
      await unlink(resolved.absolutePath);
      removed = true;
      if (resolved.ledger) dataGone = true;
    } catch {
      if (resolved.ledger && !existed) dataGone = true;
    }
  }
  // 実ファイルが消えたら台帳からも外し、保存量クォータを戻す。
  try {
    if (dataGone) {
      db.run("DELETE FROM upload_files WHERE path = ?", [all[0].rel]);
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
