import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { parseId, rows } from "@/lib/aiOps";
import { getPostVisibilityForViewer } from "@/lib/privacy";

// 投稿の編集履歴（旧本文の一覧）
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const vis = await getPostVisibilityForViewer(auth.userId, postId);
  if (!vis.exists || !vis.visible) return aiError("投稿が見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const history = rows(db, "SELECT id, content, edited_at FROM post_edit_history WHERE post_id = ? ORDER BY edited_at ASC, id ASC LIMIT ? OFFSET ?",
    [postId, clampLimit(searchParams.get("limit"), 100, 500), clampOffset(searchParams.get("offset"))]);
  const tc = db.exec("SELECT COUNT(*) FROM post_edit_history WHERE post_id = ?", [postId]);
  const total = tc.length && tc[0].values.length ? Number(tc[0].values[0][0]) : history.length;
  return NextResponse.json({ post_id: postId, history, count: total, total_count: total, page_count: history.length });
}
