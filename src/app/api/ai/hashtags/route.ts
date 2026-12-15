import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { rows } from "@/lib/aiOps";

// フォロー中ハッシュタグと、そのタグの投稿
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const following = rows(db, "SELECT hashtag, created_at FROM hashtag_follows WHERE user_id = ? ORDER BY created_at DESC", [auth.userId]);
  const tag = new URL(request.url).searchParams.get("tag");
  let posts: Record<string, unknown>[] = [];
  if (tag) {
    const t = tag.replace(/^#/, "").toLowerCase();
    posts = rows(db, `SELECT p.id, p.user_id, p.content, p.image_url, p.likes_count, p.comments_count, p.retweets_count, p.created_at,
      u.username, u.display_name, u.avatar_url FROM posts p JOIN users u ON u.id = p.user_id
      WHERE (p.is_published = 1 OR p.is_published IS NULL) AND lower(p.content) LIKE ?
      ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
      [`%#${t}%`, clampLimit(new URL(request.url).searchParams.get("limit"), 20, 100), clampOffset(new URL(request.url).searchParams.get("offset"))]);
  }
  return NextResponse.json({ following, posts });
}
