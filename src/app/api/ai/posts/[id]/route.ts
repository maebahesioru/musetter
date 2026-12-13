import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { getPostById } from "@/lib/models/post";
import { withBadges } from "@/lib/aiSerialize";
import { invalidateTrendsCache } from "@/lib/trendsCache";

function parseId(id: string): number | null {
  return /^[0-9]+$/.test(id) ? Number(id) : null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const post = await getPostById(postId);
  if (!post) return aiError("投稿が見つかりません", 404);
  const db = await getDb();
  const replies = db.exec(
    `SELECT c.id, c.content, c.created_at, c.user_id, c.likes_count, u.username, u.display_name, u.avatar_url, u.is_verified
     FROM comments c JOIN users u ON c.user_id = u.id WHERE c.post_id = ? ORDER BY c.created_at ASC LIMIT 200`,
    [postId]
  );
  const replyList = replies.length ? replies[0].values.map((row) => {
    const obj: Record<string, unknown> = {};
    replies[0].columns.forEach((col, i) => { obj[col] = row[i]; });
    return obj;
  }) : [];
  const [serialized] = await withBadges([post]);
  return NextResponse.json({ post: serialized, replies: replyList });
}

// 自分の投稿のみ削除可
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const removed = db.exec("DELETE FROM posts WHERE id = ? AND user_id = ? RETURNING id", [postId, auth.userId]);
  if (!removed.length || !removed[0].values.length) return aiError("投稿が見つからないか、自分の投稿ではありません", 404);
  await saveDb();
  invalidateTrendsCache();
  return NextResponse.json({ deleted: true, post_id: postId });
}
