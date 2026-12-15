import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, rows, one } from "@/lib/aiOps";

// 投稿の編集履歴（旧本文の一覧）
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  if (!one(db, "SELECT id FROM posts WHERE id = ?", [postId])) return aiError("投稿が見つかりません", 404);
  const history = rows(db, "SELECT id, content, created_at FROM post_edit_history WHERE post_id = ? ORDER BY created_at ASC, id ASC LIMIT 100", [postId]);
  return NextResponse.json({ post_id: postId, history, count: history.length });
}
