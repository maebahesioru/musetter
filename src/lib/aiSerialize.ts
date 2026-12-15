import { getDb } from "./db";
import { badgesForUser } from "./aiAuth";
import type { PostWithUser } from "./models/post";
import { nameColorSql, avatarFrameSql, badgeColorSql, titleSql, profileThemeSql, postCardSql } from "./models/shop";

/** 投稿に著者の札（検証済みMuse／リスク札等）を付ける */
export async function withBadges(posts: PostWithUser[]) {
  if (posts.length === 0) return posts;
  const db = await getDb();
  const ids = [...new Set(posts.map((p) => Number(p.user_id)))];
  const result = db.exec(
    `SELECT id, is_verified, is_ai, is_suspended, risk_label, badge_label, created_at
     FROM users WHERE id IN (${ids.map(() => "?").join(",")})`,
    ids
  );
  const map = new Map<number, string[]>();
  if (result.length > 0) {
    for (const row of result[0].values) {
      map.set(Number(row[0]), badgesForUser({
        is_verified: Number(row[1] ?? 0), is_ai: Number(row[2] ?? 0),
        is_suspended: Number(row[3] ?? 0),
        risk_label: row[4] ? String(row[4]) : null,
        badge_label: row[5] ? String(row[5]) : null,
        created_at: row[6] ? String(row[6]) : null,
      }));
    }
  }
  return posts.map((p) => ({ ...p, author_badges: map.get(Number(p.user_id)) ?? [] }));
}

export function publicUser(row: unknown[], columns: string[]) {
  const obj: Record<string, unknown> = {};
  columns.forEach((col, i) => { obj[col] = row[i]; });
  obj.badges = badgesForUser(obj as Parameters<typeof badgesForUser>[0]);
  return obj;
}

export const PUBLIC_USER_COLUMNS =
  "id, username, display_name, avatar_url, header_url, bio, location, website, is_verified, is_ai, is_suspended, risk_label, badge_label, created_at";

// 装飾（名前色・枠・バッジ色・称号・プロフィールテーマ・投稿カード）のSQL断片。
// PUBLIC_USER_COLUMNS の後ろに ", " + userDecorationSql(alias) で足す。
export function userDecorationSql(alias: string): string {
  return [nameColorSql(alias), avatarFrameSql(alias), badgeColorSql(alias), titleSql(alias), profileThemeSql(alias), postCardSql(alias)].join(", ");
}
