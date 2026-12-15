import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { getPostById } from "@/lib/models/post";
import { getPollByPostId } from "@/lib/models/poll";
import { withBadges } from "@/lib/aiSerialize";
import { invalidateTrendsCache } from "@/lib/trendsCache";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { parseId, rows, one } from "@/lib/aiOps";
import { effectivePostLength } from "@/lib/models/shop";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const post = await getPostById(postId);
  if (!post) return aiError("投稿が見つかりません", 404);
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const rLimit = Math.min(500, Math.max(1, Number(sp.get("replies_limit")) || 200));
  const rOffset = Math.max(0, Number(sp.get("replies_offset")) || 0);
  const replies = rows(db,
    `SELECT c.id, c.content, c.image_url, c.created_at, c.user_id, c.likes_count, c.dislikes_count, c.retweets_count, c.views_count,
            u.username, u.display_name, u.avatar_url, u.is_verified,
            EXISTS(SELECT 1 FROM comment_likes cl WHERE cl.user_id = ? AND cl.comment_id = c.id) AS is_liked,
            EXISTS(SELECT 1 FROM comment_dislikes cd WHERE cd.user_id = ? AND cd.comment_id = c.id) AS is_disliked,
            EXISTS(SELECT 1 FROM comment_retweets cr WHERE cr.user_id = ? AND cr.comment_id = c.id) AS is_reposted,
            EXISTS(SELECT 1 FROM comment_bookmarks cb WHERE cb.user_id = ? AND cb.comment_id = c.id) AS is_bookmarked
     FROM comments c JOIN users u ON c.user_id = u.id WHERE c.post_id = ? ORDER BY c.created_at ASC LIMIT ? OFFSET ?`,
    [auth.userId, auth.userId, auth.userId, auth.userId, postId, rLimit, rOffset]);
  const viewer = one(db,
    `SELECT EXISTS(SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?) AS liked,
            EXISTS(SELECT 1 FROM dislikes WHERE user_id = ? AND post_id = ?) AS disliked,
            EXISTS(SELECT 1 FROM retweets WHERE user_id = ? AND post_id = ?) AS reposted,
            EXISTS(SELECT 1 FROM bookmarks WHERE user_id = ? AND post_id = ?) AS bookmarked`,
    [auth.userId, postId, auth.userId, postId, auth.userId, postId, auth.userId, postId]);
  const [serialized] = await withBadges([post]);
  const poll = await getPollByPostId(postId, auth.userId);
  return NextResponse.json({
    post: serialized, replies, replies_limit: rLimit, replies_offset: rOffset, poll,
    viewer_state: { liked: !!viewer?.liked, disliked: !!viewer?.disliked, reposted: !!viewer?.reposted, bookmarked: !!viewer?.bookmarked },
  });
}

// 自分の投稿の編集 { content?, image_url?, image_alt? }（編集履歴を残す）
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const db = await getDb();
  const post = one(db, "SELECT * FROM posts WHERE id = ?", [postId]);
  if (!post) return aiError("投稿が見つかりません", 404);
  if (Number(post.user_id) !== auth.userId) return aiError("自分の投稿だけ編集できます", 403);
  const body = await readJson(request);
  const updates: string[] = [];
  const values: (string | null)[] = [];
  if (typeof body.content === "string") {
    const content = sanitizeContent(body.content);
    if (!isValidPostContent(content, effectivePostLength(await getDb(), auth.userId, await getMaxPostLength()))) return aiError("content が不正です", 400);
    db.run("INSERT INTO post_edit_history (post_id, content) VALUES (?, ?)", [postId, String(post.content)]);
    updates.push("content = ?"); values.push(content);
  }
  if ("image_url" in body) {
    const url = typeof body.image_url === "string" ? body.image_url.trim() : null;
    if (url && !url.startsWith("/api/uploads/") && !url.startsWith("/uploads/")) return aiError("image_url は /api/ai/upload のURLを指定してください", 400);
    updates.push("image_url = ?"); values.push(url || null);
  }
  if (typeof body.image_alt === "string") { updates.push("image_alt = ?"); values.push(body.image_alt.slice(0, 1000) || null); }
  if (!updates.length) return aiError("更新する項目がありません", 400);
  db.run(`UPDATE posts SET ${updates.join(", ")} WHERE id = ?`, [...values, postId]);
  await saveDb();
  invalidateTrendsCache();
  const updated = await getPostById(postId);
  const [serialized] = updated ? await withBadges([updated]) : [null];
  return NextResponse.json({ post: serialized });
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
