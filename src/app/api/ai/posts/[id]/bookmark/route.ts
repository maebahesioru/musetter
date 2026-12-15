import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { parseId, requirePost, notFound, toggleRelation, one } from "@/lib/aiOps";
import { canInteractWithPost } from "@/lib/privacy";

// ブックマーク追加 { folder_id? }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  if (!(await requirePost(postId))) return notFound();
  if (!(await canInteractWithPost(auth.userId, postId))) return aiError("この投稿はブックマークできません", 403);
  const body = await readJson(request);
  // フォルダの実在を保存前に検証する（404 のときにブックマークだけ残る副作用を防ぐ）
  const folderId = typeof body.folder_id === "number" ? body.folder_id : null;
  const db = await getDb();
  if (folderId !== null && !one(db, "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?", [folderId, auth.userId])) {
    return aiError("フォルダが見つかりません", 404);
  }
  const changed = await toggleRelation({ table: "bookmarks", userId: auth.userId, targetColumn: "post_id", targetId: postId, add: true });
  if (folderId !== null) {
    db.run("UPDATE bookmarks SET folder_id = ? WHERE user_id = ? AND post_id = ?", [folderId, auth.userId, postId]);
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
// 現在の状態取得
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return aiError("IDが不正です", 400);
  const db = await getDb();
  const row = one(db, "SELECT 1 AS x FROM bookmarks WHERE user_id = ? AND post_id = ?", [auth.userId, id]);
  return NextResponse.json({ post_id: id, bookmarked: !!row, active: !!row });
}
