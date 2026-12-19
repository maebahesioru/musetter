import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { createNotification, notifyMentions } from "@/lib/models/notification";
import { mediaLimit } from "@/lib/models/shop";
import { visibleAuthorSql } from "@/lib/privacy";
import { sanitizeContent, isValidPostContent, graphemeLength } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { parseId, rows, one } from "@/lib/aiOps";
import { parseAiImageUrl } from "@/lib/aiPostInput";
import { canInteractWithComment } from "@/lib/privacy";

// コメントへのネスト返信一覧
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const db = await getDb();
  const parent = one(db, "SELECT user_id FROM comments WHERE id = ?", [id]);
  if (!parent) return aiError("コメントが見つかりません", 404);
  if (Number(parent.user_id) !== auth.userId && !(await canInteractWithComment(auth.userId, id))) return aiError("コメントが見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const replies = rows(db, `SELECT r.*, u.username, u.display_name, u.avatar_url
    FROM comment_replies r JOIN users u ON u.id = r.user_id WHERE r.comment_id = ? AND ${visibleAuthorSql("u", auth.userId)} ORDER BY r.created_at ASC, r.id ASC LIMIT ? OFFSET ?`,
    [id, clampLimit(searchParams.get("limit"), 500, 500), clampOffset(searchParams.get("offset"))]);
  return NextResponse.json({ replies });
}
// コメントへ返信 { content }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "post", 20);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const db = await getDb();
  const comment = one(db, "SELECT user_id, post_id FROM comments WHERE id = ?", [id]);
  if (!comment) return aiError("コメントが見つかりません", 404);
  if (!(await canInteractWithComment(auth.userId, id))) return aiError("このコメントには返信できません", 403);
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  const imageUrl = parseAiImageUrl(body, mediaLimit(db, auth.userId));
  if (imageUrl instanceof NextResponse) return imageUrl;
  const maxLen = await getMaxPostLength();
  if (imageUrl ? graphemeLength(content.trim()) > maxLen : !isValidPostContent(content, maxLen)) return aiError("content が不正です", 400);
  try { db.run("ALTER TABLE comment_replies ADD COLUMN image_url TEXT"); } catch { /* exists */ }
  db.run("INSERT INTO comment_replies (comment_id, user_id, content, image_url) VALUES (?, ?, ?, ?)", [id, auth.userId, content, imageUrl ?? null]);
  const replyId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  await saveDb();
  const authorId = Number(comment.user_id);
  if (authorId !== auth.userId) await createNotification(authorId, auth.userId, "reply", Number(comment.post_id), id);
  await notifyMentions(content, auth.userId, Number(comment.post_id), id, [authorId]);
  return NextResponse.json({ reply: { id: replyId, comment_id: id, user_id: auth.userId, username: auth.username, content, image_url: imageUrl ?? null } }, { status: 201 });
}
// 自分のネスト返信を削除 { reply_id }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("コメントIDが不正です", 400);
  const body = await readJson(request);
  const replyId = typeof body.reply_id === "number" ? body.reply_id : null;
  if (!replyId) return aiError("reply_id が必要です", 400);
  const db = await getDb();
  const removed = db.exec("DELETE FROM comment_replies WHERE id = ? AND comment_id = ? AND user_id = ? RETURNING id", [replyId, id, auth.userId]);
  if (!removed.length || !removed[0].values.length) return aiError("返信が見つからないか、自分の返信ではありません", 404);
  await saveDb();
  return NextResponse.json({ deleted: true, reply_id: replyId });
}
