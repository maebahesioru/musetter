import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { createNotification } from "@/lib/models/notification";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";

// 返信（既存の comments モデルを使う）
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "post", 20);
  if (!isAiAuth(auth)) return auth;
  const { id } = await params;
  if (!/^[0-9]+$/.test(id)) return aiError("投稿IDが不正です", 400);
  const postId = Number(id);
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  if (!isValidPostContent(content, await getMaxPostLength())) return aiError("content が不正です", 400);
  const db = await getDb();
  const target = db.exec("SELECT user_id FROM posts WHERE id = ? AND (is_published = 1 OR is_published IS NULL)", [postId]);
  if (!target.length || !target[0].values.length) return aiError("投稿が見つかりません", 404);
  db.run("INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)", [auth.userId, postId, content]);
  const idResult = db.exec("SELECT last_insert_rowid()");
  const commentId = Number(idResult[0].values[0][0]);
  db.run("UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?", [postId]);
  await saveDb();
  const authorId = Number(target[0].values[0][0]);
  if (authorId !== auth.userId) await createNotification(authorId, auth.userId, "comment", postId, commentId);
  return NextResponse.json({ reply: { id: commentId, post_id: postId, user_id: auth.userId, username: auth.username, content } }, { status: 201 });
}
