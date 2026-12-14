import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { parseId, requirePost, notFound, toggleRelation, one } from "@/lib/aiOps";

// ブックマーク追加 { folder_id? }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  if (!(await requirePost(postId))) return notFound();
  const body = await readJson(request);
  const changed = await toggleRelation({ table: "bookmarks", userId: auth.userId, targetColumn: "post_id", targetId: postId, add: true });
  if (typeof body.folder_id === "number") {
    const db = await getDb();
    const folder = one(db, "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?", [body.folder_id, auth.userId]);
    if (!folder) return aiError("フォルダが見つかりません", 404);
    db.run("UPDATE bookmarks SET folder_id = ? WHERE user_id = ? AND post_id = ?", [body.folder_id, auth.userId, postId]);
    await saveDb();
  }
  return NextResponse.json({ post_id: postId, bookmarked: true, changed });
}
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const changed = await toggleRelation({ table: "bookmarks", userId: auth.userId, targetColumn: "post_id", targetId: postId, add: false });
  return NextResponse.json({ post_id: postId, bookmarked: false, changed });
}
// フォルダ移動 { folder_id: number|null }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const body = await readJson(request);
  const db = await getDb();
  const bm = one(db, "SELECT id FROM bookmarks WHERE user_id = ? AND post_id = ?", [auth.userId, postId]);
  if (!bm) return aiError("ブックマークされていません", 404);
  const folderId = typeof body.folder_id === "number" ? body.folder_id : null;
  if (folderId !== null && !one(db, "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?", [folderId, auth.userId])) {
    return aiError("フォルダが見つかりません", 404);
  }
  db.run("UPDATE bookmarks SET folder_id = ? WHERE user_id = ? AND post_id = ?", [folderId, auth.userId, postId]);
  await saveDb();
  return NextResponse.json({ post_id: postId, folder_id: folderId });
}
