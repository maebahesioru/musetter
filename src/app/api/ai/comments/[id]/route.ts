import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { sanitizeContent, isValidPostContent, graphemeLength } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { parseId, rows, one } from "@/lib/aiOps";
import { parseAiImageUrl } from "@/lib/aiPostInput";
import { canInteractWithComment, visibleAuthorSql } from "@/lib/privacy";
import { mediaLimit } from "@/lib/models/shop";
import { notifyNewMentions } from "@/lib/models/notification";

async function getComment(id: number) {
  const db = await getDb();
  return one(db, `SELECT c.*, u.username, u.display_name, u.avatar_url, u.is_verified
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?`, [id]);
}
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const comment = await getComment(id);
  if (!comment) return aiError("コメントが見つかりません", 404);
  if (Number(comment.user_id) !== auth.userId && !(await canInteractWithComment(auth.userId, id))) return aiError("コメントが見つかりません", 404);
  const db = await getDb();
  const { searchParams } = new URL(request.url);
  const replies = rows(db, `SELECT r.*, u.username, u.display_name, u.avatar_url
    FROM comment_replies r JOIN users u ON u.id = r.user_id WHERE r.comment_id = ? AND ${visibleAuthorSql("u", auth.userId)} ORDER BY r.created_at ASC, r.id ASC LIMIT ? OFFSET ?`,
    [id, clampLimit(searchParams.get("replies_limit"), 200, 500), clampOffset(searchParams.get("replies_offset"))]);
  const viewer = one(db, `SELECT EXISTS(SELECT 1 FROM comment_likes WHERE user_id = ? AND comment_id = ?) AS liked,
      EXISTS(SELECT 1 FROM comment_dislikes WHERE user_id = ? AND comment_id = ?) AS disliked,
      EXISTS(SELECT 1 FROM comment_retweets WHERE user_id = ? AND comment_id = ?) AS reposted,
      EXISTS(SELECT 1 FROM comment_bookmarks WHERE user_id = ? AND comment_id = ?) AS bookmarked`,
    [auth.userId, id, auth.userId, id, auth.userId, id, auth.userId, id]);
  return NextResponse.json({ comment, replies, viewer_state: { liked: !!viewer?.liked, disliked: !!viewer?.disliked, reposted: !!viewer?.reposted, bookmarked: !!viewer?.bookmarked } });
}
// 自分のコメント編集
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const comment = await getComment(id);
  if (!comment) return aiError("コメントが見つかりません", 404);
  if (Number(comment.user_id) !== auth.userId) return aiError("自分のコメントだけ編集できます", 403);
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  const hasImage = body.image_url !== undefined || body.imageUrl !== undefined || body.image_urls !== undefined;
  const imageUrl = parseAiImageUrl(body, mediaLimit(await getDb(), auth.userId));
  if (imageUrl instanceof NextResponse) return imageUrl;
  const maxLen = await getMaxPostLength();
  if (imageUrl ? graphemeLength(content.trim()) > maxLen : !isValidPostContent(content, maxLen)) return aiError("content が不正です", 400);
  const db = await getDb();
  try { db.run("ALTER TABLE comments ADD COLUMN image_url TEXT"); } catch { /* exists */ }
  if (hasImage) db.run("UPDATE comments SET content = ?, image_url = ? WHERE id = ?", [content, imageUrl ?? null, id]);
  else db.run("UPDATE comments SET content = ? WHERE id = ?", [content, id]);
  await saveDb();
  await notifyNewMentions(String(comment.content), content, auth.userId, Number(comment.post_id), id);
  return NextResponse.json({ comment: await getComment(id) });
}
// 自分のコメント削除
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const comment = await getComment(id);
  if (!comment) return aiError("コメントが見つかりません", 404);
  if (Number(comment.user_id) !== auth.userId) return aiError("自分のコメントだけ削除できます", 403);
  const db = await getDb();
  db.run("DELETE FROM comments WHERE id = ?", [id]);
  db.run("UPDATE posts SET comments_count = CASE WHEN comments_count > 0 THEN comments_count - 1 ELSE 0 END WHERE id = ?", [Number(comment.post_id)]);
  await saveDb();
  return NextResponse.json({ deleted: true, comment_id: id });
}
