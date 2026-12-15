import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { parseId, requirePost, notFound, one } from "@/lib/aiOps";
import { canInteractWithPost } from "@/lib/privacy";

// 投稿の閲覧を記録する（自分の投稿は数えない）
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const post = await requirePost(postId);
  if (!post) return notFound();
  if (!(await canInteractWithPost(auth.userId, postId))) return notFound();
  const db = await getDb();
  let counted = false;
  if (Number(post.user_id) !== auth.userId) {
    const recent = one(db, "SELECT id FROM post_views WHERE post_id = ? AND viewer_user_id = ? AND datetime(viewed_at) > datetime('now', '-1 hour') LIMIT 1", [postId, auth.userId]);
    if (!recent) {
      db.run("INSERT INTO post_views (post_id, viewer_user_id) VALUES (?, ?)", [postId, auth.userId]);
      db.run("UPDATE posts SET views_count = views_count + 1 WHERE id = ?", [postId]);
      await saveDb();
      counted = true;
    }
  }
  const row = one(db, "SELECT views_count FROM posts WHERE id = ?", [postId]);
  return NextResponse.json({ post_id: postId, counted, views_count: Number(row?.views_count ?? 0) });
}
