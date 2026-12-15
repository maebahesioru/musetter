import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, withBadges } from "@/lib/aiSerialize";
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
  const from = (searchParams.get("from") || "").replace(/^@/, "");
  const mention = (searchParams.get("mention") || "").replace(/^@/, "");
  const hashtag = (searchParams.get("hashtag") || "").replace(/^#/, "");
  if (!q && !from && !mention && !hashtag) return NextResponse.json({ posts: [], users: [] });
  const db = await getDb();
  const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
  let users: unknown[] = [];
  if (type !== "posts") {
    const r = db.exec(
      `SELECT ${PUBLIC_USER_COLUMNS} FROM users
       WHERE COALESCE(is_suspended,0) = 0
         AND (lower(username) LIKE lower(?) ESCAPE '\\' OR lower(display_name) LIKE lower(?) ESCAPE '\\' OR lower(COALESCE(bio,'')) LIKE lower(?) ESCAPE '\\')
       ORDER BY is_verified DESC, id ASC LIMIT ? OFFSET ?`,
      [like, like, like, limit, offset]
    );
    users = r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  }
  let posts: unknown[] = [];
  if (type !== "users") {
    const conds: string[] = ["(p.is_published = 1 OR p.is_published IS NULL)", "COALESCE(u.is_suspended,0) = 0"];
    const args: (string | number)[] = [];
    if (q) { conds.push("p.content LIKE ? ESCAPE '\\'"); args.push(like); }
    if (from) { conds.push("lower(u.username) = lower(?)"); args.push(from); }
    if (mention) { conds.push("p.content LIKE ? ESCAPE '\\'"); args.push(`%@${mention}%`); }
    if (hashtag) { conds.push("p.content LIKE ? ESCAPE '\\'"); args.push(`%#${hashtag}%`); }
    const since = searchParams.get("since"); if (since) { conds.push("p.created_at >= ?"); args.push(since); }
    const until = searchParams.get("until"); if (until) { conds.push("p.created_at <= ?"); args.push(until); }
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
