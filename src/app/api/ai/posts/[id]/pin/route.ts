import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, requirePost, notFound } from "@/lib/aiOps";
import { pinLimit } from "@/lib/models/shop";

// 自分の投稿のピン留め／解除（ピン留めは1件まで、既存は外れる）
async function handle(request: NextRequest, params: Promise<{ id: string }>, pin: boolean) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const post = await requirePost(postId);
  if (!post) return notFound();
  if (Number(post.user_id) !== auth.userId) return aiError("自分の投稿だけピン留めできます", 403);
  const db = await getDb();
  const unpinnedPostIds: number[] = [];
  if (pin) {
    const limit = pinLimit(db, auth.userId);
    const pinned = db.exec("SELECT id FROM posts WHERE user_id = ? AND is_pinned = 1 AND id != ? ORDER BY id ASC", [auth.userId, postId]);
    const pinnedIds = pinned.length ? pinned[0].values.map((r) => Number(r[0])) : [];
    // 上限を超える分だけ古い順に外し、外した投稿IDを応答に含める
    for (const oldId of pinnedIds.slice(0, Math.max(0, pinnedIds.length - (limit - 1)))) {
      db.run("UPDATE posts SET is_pinned = 0 WHERE id = ?", [oldId]);
      unpinnedPostIds.push(oldId);
    }
  }
  db.run("UPDATE posts SET is_pinned = ? WHERE id = ?", [pin ? 1 : 0, postId]);
  await saveDb();
  return NextResponse.json({ post_id: postId, pinned: pin, pin_limit: pinLimit(db, auth.userId), unpinned_post_ids: unpinnedPostIds });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) { return handle(request, params, false); }
