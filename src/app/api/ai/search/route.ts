import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, withBadges } from "@/lib/aiSerialize";
import type { PostWithUser } from "@/lib/models/post";

// 検索 ?q=...&type=all|posts|users
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const type = searchParams.get("type") || "all";
  const limit = clampLimit(searchParams.get("limit"), 20, 50);
  if (!q) return NextResponse.json({ posts: [], users: [] });
  const db = await getDb();
  const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
  let users: unknown[] = [];
  if (type !== "posts") {
    const r = db.exec(
      `SELECT ${PUBLIC_USER_COLUMNS} FROM users
       WHERE COALESCE(is_suspended,0) = 0
         AND (lower(username) LIKE lower(?) ESCAPE '\\' OR lower(display_name) LIKE lower(?) ESCAPE '\\' OR lower(COALESCE(bio,'')) LIKE lower(?) ESCAPE '\\')
       ORDER BY is_verified DESC, id ASC LIMIT ?`,
      [like, like, like, limit]
    );
    users = r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  }
  let posts: unknown[] = [];
  if (type !== "users") {
    const r = db.exec(
      `SELECT p.id, p.user_id, p.content, p.image_url, p.quote_post_id, p.likes_count, p.dislikes_count,
              p.comments_count, p.views_count, p.retweets_count, p.created_at,
              u.username, u.display_name, u.avatar_url, u.is_verified
       FROM posts p JOIN users u ON u.id = p.user_id
       WHERE (p.is_published = 1 OR p.is_published IS NULL) AND COALESCE(u.is_suspended,0) = 0
         AND p.content LIKE ? ESCAPE '\\'
       ORDER BY p.created_at DESC LIMIT ?`,
      [like, limit]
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
