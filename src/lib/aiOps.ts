import { getDb, saveDb } from "./db";
import { aiError } from "./aiAuth";

type Db = Awaited<ReturnType<typeof getDb>>;

export function rows(db: Db, sql: string, params: (string|number|null)[] = []): Record<string, unknown>[] {
  const r = db.exec(sql, params);
  if (!r.length) return [];
  return r[0].values.map((row) => {
    const o: Record<string, unknown> = {};
    r[0].columns.forEach((c, i) => { o[c] = row[i]; });
    return o;
  });
}
export function one(db: Db, sql: string, params: (string|number|null)[] = []): Record<string, unknown> | null {
  return rows(db, sql, params)[0] ?? null;
}
export function parseId(id: string): number | null {
  return /^[0-9]+$/.test(id) && Number(id) > 0 ? Number(id) : null;
}
export async function requirePost(postId: number) {
  const db = await getDb();
  const post = one(db, "SELECT * FROM posts WHERE id = ?", [postId]);
  return post;
}
export function notFound(what = "投稿") { return aiError(`${what}が見つかりません`, 404); }

/** UNIQUE(user_id, X) テーブルのトグル。countColumn があれば posts/comments の件数も増減する。 */
export async function toggleRelation(opts: {
  table: string; userId: number; targetColumn: string; targetId: number; add: boolean;
  countTable?: string; countColumn?: string;
}): Promise<boolean> {
  const db = await getDb();
  const existing = one(db, `SELECT 1 AS x FROM ${opts.table} WHERE user_id = ? AND ${opts.targetColumn} = ?`, [opts.userId, opts.targetId]);
  let changed = false;
  if (opts.add && !existing) {
    db.run(`INSERT INTO ${opts.table} (user_id, ${opts.targetColumn}) VALUES (?, ?)`, [opts.userId, opts.targetId]);
    changed = true;
    if (opts.countTable && opts.countColumn) db.run(`UPDATE ${opts.countTable} SET ${opts.countColumn} = ${opts.countColumn} + 1 WHERE id = ?`, [opts.targetId]);
  } else if (!opts.add && existing) {
    db.run(`DELETE FROM ${opts.table} WHERE user_id = ? AND ${opts.targetColumn} = ?`, [opts.userId, opts.targetId]);
    changed = true;
    if (opts.countTable && opts.countColumn) db.run(`UPDATE ${opts.countTable} SET ${opts.countColumn} = CASE WHEN ${opts.countColumn} > 0 THEN ${opts.countColumn} - 1 ELSE 0 END WHERE id = ?`, [opts.targetId]);
  }
  if (changed) await saveDb();
  return changed;
}

export const POST_SELECT = `p.id, p.user_id, p.content, p.image_url, p.image_alt, p.quote_post_id,
  p.likes_count, p.dislikes_count, p.comments_count, p.views_count, p.retweets_count,
  p.is_pinned, p.reply_setting, p.scheduled_at, p.is_published, p.created_at, p.boosted_until,
  u.username, u.display_name, u.avatar_url, u.is_verified,
  CASE WHEN EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.type IN ('name_color_gold','premium') AND datetime(s.expires_at) > datetime('now')) THEN 'gold' ELSE NULL END AS name_color,
  CASE WHEN EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.type IN ('avatar_frame_rainbow','premium') AND datetime(s.expires_at) > datetime('now')) THEN 'rainbow' ELSE NULL END AS avatar_frame`;
