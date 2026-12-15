import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, toggleRelation, one } from "@/lib/aiOps";
import { canInteractWithComment } from "@/lib/privacy";
import { createNotification } from "@/lib/models/notification";

async function handle(request: NextRequest, params: Promise<{ id: string }>, add: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const db = await getDb();
  const comment = one(db, "SELECT user_id, post_id FROM comments WHERE id = ?", [id]);
  if (!comment) return aiError("コメントが見つかりません", 404);
  if (add && !(await canInteractWithComment(auth.userId, id))) return aiError("このコメントには反応できません", 403);
  // 解除自体は許可するが、見えないコメントでは件数を返さない（オラクル防止）
  const visible = add || (await canInteractWithComment(auth.userId, id));
  // いいねとタタナイは相互排他（UI版と同等）: いいねを付けたらタタナイを外す
  const removedDislike = add
    ? await toggleRelation({ table: "comment_dislikes", userId: auth.userId, targetColumn: "comment_id", targetId: id, add: false, countTable: "comments", countColumn: "dislikes_count" })
    : false;
  const ownChanged = await toggleRelation({ table: "comment_likes", userId: auth.userId, targetColumn: "comment_id", targetId: id, add, countTable: "comments", countColumn: "likes_count" });
  const changed = ownChanged || removedDislike;
  if (add && ownChanged && Number(comment.user_id) !== auth.userId) {
    await createNotification(Number(comment.user_id), auth.userId, "comment_like", Number(comment.post_id), id);
  }
  const row = one(db, "SELECT likes_count, dislikes_count FROM comments WHERE id = ?", [id]);
  return NextResponse.json({ comment_id: id, active: add, changed, count: visible && row ? Number(row.likes_count ?? 0) : null, likes_count: visible && row ? Number(row.likes_count ?? 0) : null, dislikes_count: visible && row ? Number(row.dislikes_count ?? 0) : null });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
// 現在の状態取得
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return aiError("IDが不正です", 400);
  const db = await getDb();
  const row = one(db, "SELECT 1 AS x FROM comment_likes WHERE user_id = ? AND comment_id = ?", [auth.userId, id]);
  return NextResponse.json({ comment_id: id, liked: !!row, active: !!row });
}
