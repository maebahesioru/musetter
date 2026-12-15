import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { withBadges } from "@/lib/aiSerialize";
import type { PostWithUser } from "@/lib/models/post";
import { parseId, rows, POST_SELECT } from "@/lib/aiOps";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  const quotes = rows(db,
    `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id
     WHERE p.quote_post_id = ? AND (p.is_published = 1 OR p.is_published IS NULL)
     ORDER BY ${searchParams.get("sort") === "relevant" ? "p.likes_count DESC, p.retweets_count DESC, p.created_at DESC" : "p.created_at DESC"} LIMIT ? OFFSET ?`,
    [postId, clampLimit(searchParams.get("limit"), 20, 100), clampOffset(searchParams.get("offset"))]);
  return NextResponse.json({ quotes: await withBadges(quotes as unknown as PostWithUser[]) });
}
