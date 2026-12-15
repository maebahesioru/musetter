import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { addRetweet, removeRetweet } from "@/lib/models/retweet";
import { createNotification } from "@/lib/models/notification";
import { rewardRepostReceived } from "@/lib/models/rewards";
import { canInteractWithPost } from "@/lib/privacy";
import { one } from "@/lib/aiOps";

async function handle(request: NextRequest, params: Promise<{ id: string }>, repost: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const { id } = await params;
  if (!/^[0-9]+$/.test(id)) return aiError("投稿IDが不正です", 400);
  const postId = Number(id);
  const db = await getDb();
  const target = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
  if (!target.length || !target[0].values.length) return aiError("投稿が見つかりません", 404);
  if (repost && !(await canInteractWithPost(auth.userId, postId))) return aiError("この投稿はリポストできません", 403);
  // 解除自体は許可するが、見えない投稿では件数を返さない（オラクル防止）
  const visible = repost || (await canInteractWithPost(auth.userId, postId));
  const changed = repost ? await addRetweet(auth.userId, postId) : await removeRetweet(auth.userId, postId);
  if (repost && changed) {
    const authorId = Number(target[0].values[0][0]);
    if (authorId !== auth.userId) {
      await createNotification(authorId, auth.userId, "retweet", postId);
      await rewardRepostReceived(authorId, auth.userId, postId);
    }
  }
  const after = db.exec("SELECT retweets_count FROM posts WHERE id = ?", [postId]);
  return NextResponse.json({ post_id: postId, reposted: repost, changed, retweets_count: visible ? Number(after[0].values[0][0]) : null });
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
  const row = one(db, "SELECT 1 AS x FROM retweets WHERE user_id = ? AND post_id = ?", [auth.userId, id]);
  return NextResponse.json({ post_id: id, reposted: !!row, active: !!row });
}
