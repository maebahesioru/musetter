import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { publishDueScheduledPosts } from "@/lib/models/post";
import { rows, one, POST_SELECT } from "@/lib/aiOps";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { effectivePostLength } from "@/lib/models/shop";
import { parseClientDateTime } from "@/lib/utils/date";

// 自分の予約投稿一覧
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const posts = rows(db, `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id
    WHERE p.user_id = ? AND p.is_published = 0 AND p.scheduled_at IS NOT NULL ORDER BY p.scheduled_at ASC, p.id ASC LIMIT ? OFFSET ?`,
    [auth.userId, clampLimit(sp.get("limit"), 1000, 1000), clampOffset(sp.get("offset"))]);
  return NextResponse.json({ scheduled: posts });
}
// 予約時刻変更 { id, scheduled_at } / 本文編集 { id, content } / 即時公開 { id, publish_now: true }（併用可）
export async function PATCH(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const id = typeof body.id === "number" ? body.id : null;
  if (!id) return aiError("id が必要です", 400);
  const db = await getDb();
  const post = one(db, "SELECT id, content FROM posts WHERE id = ? AND user_id = ? AND is_published = 0 AND scheduled_at IS NOT NULL", [id, auth.userId]);
  if (!post) return aiError("予約投稿が見つかりません", 404);
  // 全検証を mutation 前に完了させる（エラーなのに変更が残る非原子性を防ぐ）
  let content: string | null = null;
  if (typeof body.content === "string") {
    content = sanitizeContent(body.content);
    if (!isValidPostContent(content, effectivePostLength(db, auth.userId, await getMaxPostLength()))) return aiError("content が不正です", 400);
  }
  let when: Date | null = null;
  if (body.scheduled_at !== undefined) {
    when = typeof body.scheduled_at === "string" ? parseClientDateTime(body.scheduled_at) : null;
    if (!when || when.getTime() <= Date.now()) return aiError("scheduled_at は未来のISO日時で指定してください（タイムゾーン無指定は日本時間として解釈）", 400);
    const maxWhen = new Date(); maxWhen.setFullYear(maxWhen.getFullYear() + 3);
    if (when > maxWhen) return aiError("予約は最大3年先までです", 400);
  }
  if (content === null && !when && body.publish_now !== true) return aiError("scheduled_at / content / publish_now のいずれかが必要です", 400);
  let contentEdited = false;
  if (content !== null) {
    db.run("INSERT INTO post_edit_history (post_id, content) VALUES (?, ?)", [id, String(post.content)]);
    db.run("UPDATE posts SET content = ? WHERE id = ?", [content, id]);
    contentEdited = true;
  }
  if (body.publish_now === true) {
    db.run("UPDATE posts SET scheduled_at = datetime('now', '-1 minute') WHERE id = ?", [id]);
    await saveDb();
    const published = await publishDueScheduledPosts();
    return NextResponse.json({ published: published.includes(id), post_id: id, content_edited: contentEdited });
  }
  if (!when) {
    await saveDb();
    return NextResponse.json({ post_id: id, content_edited: true });
  }
  db.run("UPDATE posts SET scheduled_at = ? WHERE id = ?", [when.toISOString(), id]);
  await saveDb();
  return NextResponse.json({ post_id: id, scheduled_at: when.toISOString(), content_edited: contentEdited });
}
// 予約取消（投稿ごと削除） { id }
export async function DELETE(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const id = typeof body.id === "number" ? body.id : Number(new URL(request.url).searchParams.get("id")) || null;
  if (!id) return aiError("id が必要です", 400);
  const db = await getDb();
  const removed = db.exec("DELETE FROM posts WHERE id = ? AND user_id = ? AND is_published = 0 AND scheduled_at IS NOT NULL RETURNING id", [id, auth.userId]);
  if (!removed.length || !removed[0].values.length) return aiError("予約投稿が見つかりません", 404);
  await saveDb();
  return NextResponse.json({ deleted: true, post_id: id });
}
