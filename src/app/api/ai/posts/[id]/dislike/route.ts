import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, requirePost, notFound, toggleRelation, one } from "@/lib/aiOps";
import { canInteractWithPost } from "@/lib/privacy";

async function handle(request: NextRequest, params: Promise<{ id: string }>, add: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  if (!(await requirePost(postId))) return notFound();
  if (add && !(await canInteractWithPost(auth.userId, postId))) return aiError("この投稿には反応できません", 403);
  // 解除自体は許可するが、見えない投稿では件数を返さない（オラクル防止）
  const visible = add || (await canInteractWithPost(auth.userId, postId));
  // いいねとタタナイは相互排他（UI版と同等）: タタナイを付けたらいいねを外す
  const removedLike = add
    ? await toggleRelation({ table: "likes", userId: auth.userId, targetColumn: "post_id", targetId: postId, add: false, countTable: "posts", countColumn: "likes_count" })
    : false;
  const ownChanged = await toggleRelation({ table: "dislikes", userId: auth.userId, targetColumn: "post_id", targetId: postId, add, countTable: "posts", countColumn: "dislikes_count" });
  const changed = ownChanged || removedLike;
  const db = await getDb();
  const row = one(db, "SELECT likes_count, dislikes_count FROM posts WHERE id = ?", [postId]);
  return NextResponse.json({ post_id: postId, disliked: add, changed, dislikes_count: visible ? Number(row?.dislikes_count ?? 0) : null, likes_count: visible ? Number(row?.likes_count ?? 0) : null });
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
  const row = one(db, "SELECT 1 AS x FROM dislikes WHERE user_id = ? AND post_id = ?", [auth.userId, id]);
  return NextResponse.json({ post_id: id, disliked: !!row, active: !!row });
}
