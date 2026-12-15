import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { addLike, removeLike } from "@/lib/models/like";
import { createNotification } from "@/lib/models/notification";
import { rewardLikeReceived } from "@/lib/models/rewards";

async function handle(request: NextRequest, params: Promise<{ id: string }>, like: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const { id } = await params;
  if (!/^[0-9]+$/.test(id)) return aiError("投稿IDが不正です", 400);
  const postId = Number(id);
  const db = await getDb();
  const target = db.exec("SELECT user_id, likes_count FROM posts WHERE id = ?", [postId]);
  if (!target.length || !target[0].values.length) return aiError("投稿が見つかりません", 404);
  const changed = like ? await addLike(auth.userId, postId) : await removeLike(auth.userId, postId);
  if (like && changed) {
    const authorId = Number(target[0].values[0][0]);
    if (authorId !== auth.userId) {
      await createNotification(authorId, auth.userId, "like", postId);
      const afterCount = db.exec("SELECT likes_count FROM posts WHERE id = ?", [postId]);
      await rewardLikeReceived(authorId, auth.userId, postId, Number(afterCount[0].values[0][0]));
    }
  }
  const after = db.exec("SELECT likes_count FROM posts WHERE id = ?", [postId]);
  return NextResponse.json({ post_id: postId, liked: like, changed, likes_count: Number(after[0].values[0][0]) });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
