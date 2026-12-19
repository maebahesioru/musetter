import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { addLike, removeLike } from "@/lib/models/like";
import { createNotification } from "@/lib/models/notification";
import { rewardLikeReceived } from "@/lib/models/rewards";
import { toggleRelation, one, parseId } from "@/lib/aiOps";
import { canInteractWithPost } from "@/lib/privacy";
import { hasActiveBetOnPost } from "@/lib/models/wallet/betting";

async function handle(request: NextRequest, params: Promise<{ id: string }>, like: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const target = db.exec("SELECT user_id, likes_count FROM posts WHERE id = ?", [postId]);
  if (!target.length || !target[0].values.length) return aiError("投稿が見つかりません", 404);
  // 解除自体は許可するが、見えない投稿では件数を返さない（オラクル防止）
  const visible = like || (await canInteractWithPost(auth.userId, postId));
  if (like) {
    if (!(await canInteractWithPost(auth.userId, postId))) return aiError("この投稿にはいいねできません", 403);
    // ベット中はいいね数が判定材料になるため自分のいいね操作を禁止（UI版と同等）
    if (await hasActiveBetOnPost(auth.userId, postId)) return aiError("ベット中の投稿にはいいねできません", 403);
  } else {
    // 解除も同様（精算直前にいいねを消して他人の勝敗を反転させない。UI版と同等）
    if (await hasActiveBetOnPost(auth.userId, postId)) return aiError("ベット中の投稿のいいねは解除できません", 403);
  }
  // いいねとタタナイは相互排他（UI版と同等）: いいねを付けたらタタナイを外す
  const removedDislike = like
    ? await toggleRelation({ table: "dislikes", userId: auth.userId, targetColumn: "post_id", targetId: postId, add: false, countTable: "posts", countColumn: "dislikes_count" })
    : false;
  const ownChanged = like ? await addLike(auth.userId, postId) : await removeLike(auth.userId, postId);
  const changed = ownChanged || removedDislike;
  if (like && ownChanged) {
    const authorId = Number(target[0].values[0][0]);
    if (authorId !== auth.userId) {
      await createNotification(authorId, auth.userId, "like", postId);
      const afterCount = db.exec("SELECT likes_count FROM posts WHERE id = ?", [postId]);
      await rewardLikeReceived(authorId, auth.userId, postId, Number(afterCount[0].values[0][0]));
    }
  }
  const after = one(db, "SELECT likes_count, dislikes_count FROM posts WHERE id = ?", [postId]);
  return NextResponse.json({ post_id: postId, liked: like, changed, likes_count: visible ? Number(after?.likes_count ?? 0) : null, dislikes_count: visible ? Number(after?.dislikes_count ?? 0) : null });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
// 現在の状態取得
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("IDが不正です", 400);
  const db = await getDb();
  const row = one(db, "SELECT 1 AS x FROM likes WHERE user_id = ? AND post_id = ?", [auth.userId, id]);
  return NextResponse.json({ post_id: id, liked: !!row, active: !!row });
}
