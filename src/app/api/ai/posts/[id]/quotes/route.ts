import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { withBadges } from "@/lib/aiSerialize";
import type { PostWithUser } from "@/lib/models/post";
import { parseId, rows, POST_SELECT } from "@/lib/aiOps";
import { visiblePostSql, getPostVisibilityForViewer } from "@/lib/privacy";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  // 引用元自体が見えない相手には引用一覧も見せない
  const vis = await getPostVisibilityForViewer(auth.userId, postId);
  if (!vis.exists || !vis.visible) return aiError("投稿が見つかりません", 404);
  const quotes = rows(db,
    `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id
     WHERE p.quote_post_id = ? AND ${visiblePostSql("p", "u", auth.userId)}
     ORDER BY ${searchParams.get("sort") === "relevant" ? "p.likes_count DESC, p.retweets_count DESC, p.created_at DESC, p.id DESC" : "p.created_at DESC, p.id DESC"} LIMIT ? OFFSET ?`,
    [postId, clampLimit(searchParams.get("limit"), 20, 100), clampOffset(searchParams.get("offset"))]);
  return NextResponse.json({ quotes: await withBadges(quotes as unknown as PostWithUser[]) });
}
