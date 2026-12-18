import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { sanitizeContent, graphemeLength } from "@/lib/sanitize";
import { rows, one } from "@/lib/aiOps";
import { createPost } from "@/lib/models/post";
import { parseAiPostInput, parseAiUploadUrl } from "@/lib/aiPostInput";
import { getMaxPostLength } from "@/lib/settings";
import { effectivePostLength, draftLimit } from "@/lib/models/shop";
import { rewardPostCreated } from "@/lib/models/rewards";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const { searchParams } = new URL(request.url);
  const drafts = rows(db, "SELECT id, content, image_url, created_at, updated_at FROM drafts WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?",
    [auth.userId, clampLimit(searchParams.get("limit"), 100, 100), clampOffset(searchParams.get("offset"))]);
  return NextResponse.json({ drafts });
}
// 下書き作成/更新 { id?, content, image_url? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 60);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const db = await getDb();
  // 下書きを投稿する { id, publish: true }
  if (body.publish === true && typeof body.id === "number") {
    const draft = one(db, "SELECT * FROM drafts WHERE id = ? AND user_id = ?", [body.id, auth.userId]);
    if (!draft) return aiError("下書きが見つかりません", 404);
    // 公開時も通常投稿と同じ入力検証を通す（上限バイパス・空投稿の防止）
    const input = await parseAiPostInput(
      { content: typeof draft.content === "string" ? draft.content : "", image_url: draft.image_url ?? undefined },
      { allowEmptyContent: true, userId: auth.userId }
    );
    if (input instanceof NextResponse) return input;
    if (!input.content.trim() && !input.imageUrl) return aiError("空の下書きは公開できません（本文か画像が必要です）", 400);
    const post = await createPost(auth.userId, input.content, input.imageUrl);
    db.run("DELETE FROM drafts WHERE id = ?", [body.id]);
    await saveDb();
    // 下書き公開も通常投稿と同じ報酬（投稿作成・1日最初の投稿）
    await rewardPostCreated(auth.userId, post.id, false);
    return NextResponse.json({ published: true, post_id: post.id, draft_id: body.id }, { status: 201 });
  }
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  if (!content && !(typeof body.image_url === "string" && body.image_url)) return aiError("content が必要です", 400);
  // 保存時も投稿上限（ショップ拡張込みの実効上限）を超える本文を受け付けない
  const maxLength = effectivePostLength(db, auth.userId, await getMaxPostLength());
  if (graphemeLength(content) > maxLength) return aiError(`content は${maxLength}文字以内にしてください`, 400);
  const imageUrl = parseAiUploadUrl(body.image_url);
  if (body.image_url !== undefined && body.image_url !== null && body.image_url !== "" && !imageUrl) return aiError("image_url が不正です（アップロード済みURLを2048文字以内で指定してください）", 400);
  if (typeof body.id === "number") {
    const existing = one(db, "SELECT * FROM drafts WHERE id = ? AND user_id = ?", [body.id, auth.userId]);
    if (!existing) return aiError("下書きが見つかりません", 404);
    const nextImage = "image_url" in body ? imageUrl : (existing.image_url ? String(existing.image_url) : null);
    db.run("UPDATE drafts SET content = ?, image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [content, nextImage, body.id]);
    await saveDb();
    return NextResponse.json({ draft: one(db, "SELECT * FROM drafts WHERE id = ?", [body.id]) });
  }
  const count = one(db, "SELECT COUNT(*) AS c FROM drafts WHERE user_id = ?", [auth.userId]);
  const maxDrafts = draftLimit(db, auth.userId);
  if (Number(count?.c ?? 0) >= maxDrafts) return aiError(`下書きは${maxDrafts}件までです`, 400);
  db.run("INSERT INTO drafts (user_id, content, image_url) VALUES (?, ?, ?)", [auth.userId, content, imageUrl]);
  const id = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  await saveDb();
  return NextResponse.json({ draft: one(db, "SELECT * FROM drafts WHERE id = ?", [id]) }, { status: 201 });
}
export async function DELETE(request: NextRequest) {
  const auth = await requireAi(request, "write", 60);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const id = typeof body.id === "number" ? body.id : Number(new URL(request.url).searchParams.get("id")) || null;
  if (!id) return aiError("id が必要です", 400);
  const db = await getDb();
  const removed = db.exec("DELETE FROM drafts WHERE id = ? AND user_id = ? RETURNING id", [id, auth.userId]);
  if (!removed.length || !removed[0].values.length) return aiError("下書きが見つかりません", 404);
  await saveDb();
  return NextResponse.json({ deleted: true, draft_id: id });
}
