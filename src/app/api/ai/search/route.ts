import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, withBadges } from "@/lib/aiSerialize";
import { getBlockRelatedUserIds } from "@/lib/privacy";
import type { PostWithUser } from "@/lib/models/post";

// 検索 ?q=...&type=all|posts|users&from=&mention=&hashtag=&since=&until=&min_likes=&min_reposts=&min_replies=&media=1&sort=latest|top
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const type = searchParams.get("type") || "all";
  const limit = clampLimit(searchParams.get("limit"), 20, 50);
  const offset = clampOffset(searchParams.get("offset"));
  const from = (searchParams.get("from") || "").trim().replace(/^@/, "");
  const mention = (searchParams.get("mention") || "").trim().replace(/^@/, "");
  const hashtag = (searchParams.get("hashtag") || "").trim().replace(/^#/, "");
  if (!q && !from && !mention && !hashtag) return NextResponse.json({ posts: [], users: [] });
  const db = await getDb();
  // UI版検索と同等に、ブロック（双方向）・ミュート相手を除外する
  const excludedIds = new Set(await getBlockRelatedUserIds(auth.userId));
  const muted = db.exec("SELECT muted_user_id FROM user_mutes WHERE user_id = ?", [auth.userId]);
  if (muted.length) for (const row of muted[0].values) excludedIds.add(Number(row[0]));
  const excludedList = [...excludedIds];
  const escapeLike = (s: string) => s.replace(/[%_\\]/g, "\\$&");
  const like = `%${escapeLike(q)}%`;
  let users: unknown[] = [];
  // ユーザー検索は本文クエリがあるときのみ（q 空で from 等だけの指定で全ユーザーを返さない）
  if (type !== "posts" && q) {
    const r = db.exec(
      `SELECT ${PUBLIC_USER_COLUMNS} FROM users
       WHERE COALESCE(is_suspended,0) = 0
         AND (lower(username) LIKE lower(?) ESCAPE '\\' OR lower(display_name) LIKE lower(?) ESCAPE '\\' OR lower(COALESCE(bio,'')) LIKE lower(?) ESCAPE '\\')
         AND (COALESCE(is_private,0) = 0 OR id = ?
              OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = users.id))
         ${excludedList.length ? `AND id NOT IN (${excludedList.map(() => "?").join(",")})` : ""}
       ORDER BY is_verified DESC, id ASC LIMIT ? OFFSET ?`,
      [like, like, like, auth.userId, auth.userId, ...excludedList, limit, offset]
    );
    users = r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  }
  let posts: unknown[] = [];
  if (type !== "users") {
    const conds: string[] = ["(p.is_published = 1 OR p.is_published IS NULL)", "COALESCE(u.is_suspended,0) = 0",
      "(COALESCE(u.is_private,0) = 0 OR u.id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))"];
    const args: (string | number)[] = [auth.userId, auth.userId];
    if (excludedList.length) {
      conds.push(`u.id NOT IN (${excludedList.map(() => "?").join(",")})`);
      args.push(...excludedList);
    }
    if (q) { conds.push("p.content LIKE ? ESCAPE '\\'"); args.push(like); }
    if (from) { conds.push("lower(u.username) = lower(?)"); args.push(from); }
    if (mention) { conds.push("p.content LIKE ? ESCAPE '\\'"); args.push(`%@${escapeLike(mention)}%`); }
    if (hashtag) { conds.push("p.content LIKE ? ESCAPE '\\'"); args.push(`%#${escapeLike(hashtag)}%`); }
    const since = searchParams.get("since"); if (since) { conds.push("p.created_at >= ?"); args.push(since); }
    const until = searchParams.get("until");
    if (until) {
      conds.push("p.created_at <= ?");
      // 日付のみ指定はその日の終わりまで含める（UI版と同等）
      args.push(/^\d{4}-\d{2}-\d{2}$/.test(until) ? `${until} 23:59:59` : until);
    }
    const minLikes = Number(searchParams.get("min_likes")) || 0; if (minLikes > 0) { conds.push("p.likes_count >= ?"); args.push(minLikes); }
    const minReposts = Number(searchParams.get("min_reposts")) || 0; if (minReposts > 0) { conds.push("p.retweets_count >= ?"); args.push(minReposts); }
    const minReplies = Number(searchParams.get("min_replies")) || 0; if (minReplies > 0) { conds.push("p.comments_count >= ?"); args.push(minReplies); }
    if (searchParams.get("media") === "1") conds.push("p.image_url IS NOT NULL AND p.image_url != ''");
    const order = searchParams.get("sort") === "top" ? "p.likes_count DESC, p.created_at DESC" : "p.created_at DESC";
    const r = db.exec(
      `SELECT p.id, p.user_id, p.content, p.image_url, p.image_alt, p.quote_post_id, p.likes_count, p.dislikes_count,
              p.comments_count, p.views_count, p.retweets_count, p.created_at, p.is_pinned, p.reply_setting, p.scheduled_at, p.is_published, p.boosted_until,
              u.username, u.display_name, u.avatar_url, u.is_verified
       FROM posts p JOIN users u ON u.id = p.user_id
       WHERE ${conds.join(" AND ")}
       ORDER BY ${order} LIMIT ? OFFSET ?`,
      [...args, limit, offset]
    );
    const raw = r.length ? r[0].values.map((row) => {
      const obj: Record<string, unknown> = {};
      r[0].columns.forEach((col, i) => { obj[col] = row[i]; });
      return obj;
    }) : [];
    posts = await withBadges(raw as unknown as PostWithUser[]);
  }
  return NextResponse.json({ query: q, posts, users });
}
