import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { rows } from "@/lib/aiOps";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  const replies = rows(db,
    `SELECT c.id, c.post_id, c.content, c.likes_count, c.dislikes_count, c.retweets_count, c.created_at,
            p.content AS post_content, pu.username AS post_author_username
     FROM comments c JOIN posts p ON p.id = c.post_id JOIN users pu ON pu.id = p.user_id
     WHERE c.user_id = ? ORDER BY c.created_at DESC LIMIT ? OFFSET ?`,
    [targetId, clampLimit(searchParams.get("limit"), 20, 100), clampOffset(searchParams.get("offset"))]);
  return NextResponse.json({ replies });
}
