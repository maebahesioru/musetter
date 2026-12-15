import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { rows } from "@/lib/aiOps";
import { visibleAuthorSql, canViewUserContent } from "@/lib/privacy";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  if (!(await canViewUserContent(auth.userId, targetId))) return NextResponse.json({ replies: [] });
  const replies = rows(db,
    `SELECT c.id, c.post_id, c.content, c.likes_count, c.dislikes_count, c.retweets_count, c.created_at,
            p.content AS post_content, pu.username AS post_author_username
     FROM comments c JOIN posts p ON p.id = c.post_id JOIN users pu ON pu.id = p.user_id JOIN users cu ON cu.id = c.user_id
     WHERE c.user_id = ? AND (p.is_published = 1 OR p.is_published IS NULL OR p.user_id = ${auth.userId})
       AND ${visibleAuthorSql("pu", auth.userId)} AND ${visibleAuthorSql("cu", auth.userId)}
     ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`,
    [targetId, clampLimit(searchParams.get("limit"), 20, 100), clampOffset(searchParams.get("offset"))]);
  return NextResponse.json({ replies });
}
