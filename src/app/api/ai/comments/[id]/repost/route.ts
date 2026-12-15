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
  const changed = await toggleRelation({ table: "comment_retweets", userId: auth.userId, targetColumn: "comment_id", targetId: id, add, countTable: "comments", countColumn: "retweets_count" });
  if (add && changed && Number(comment.user_id) !== auth.userId) {
    await createNotification(Number(comment.user_id), auth.userId, "comment_retweet", Number(comment.post_id), id);
  }
  const row = one(db, "SELECT retweets_count AS c FROM comments WHERE id = ?", [id]);
  return NextResponse.json({ comment_id: id, active: add, changed, count: visible && row ? Number(row.c ?? 0) : null });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
