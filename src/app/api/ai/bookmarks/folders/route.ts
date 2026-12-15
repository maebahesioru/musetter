import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { rows, one } from "@/lib/aiOps";
import { bookmarkFolderLimit } from "@/lib/models/shop";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const folders = rows(db, `SELECT f.id, f.name, f.created_at,
    (SELECT COUNT(*) FROM bookmarks b WHERE b.folder_id = f.id AND b.user_id = ?) AS count
    FROM bookmark_folders f WHERE f.user_id = ? ORDER BY f.created_at ASC, f.id ASC LIMIT ? OFFSET ?`,
    [auth.userId, auth.userId, clampLimit(sp.get("limit"), 1000, 1000), clampOffset(sp.get("offset"))]);
  return NextResponse.json({ folders });
}
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const name = sanitizeContent(typeof body.name === "string" ? body.name : "").trim();
  if (!name) return aiError("name が必要です", 400);
  if (name.length > 100) return aiError("name は100文字以内です", 400);
  const db = await getDb();
  const maxFolders = bookmarkFolderLimit(db, auth.userId);
  const folderCount = Number(db.exec("SELECT COUNT(*) FROM bookmark_folders WHERE user_id = ?", [auth.userId])[0]?.values[0]?.[0] ?? 0);
  if (folderCount >= maxFolders) return aiError(`ブックマークフォルダは${maxFolders}件まで作成できます`, 400);
  db.run("INSERT INTO bookmark_folders (user_id, name) VALUES (?, ?)", [auth.userId, name]);
  const id = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  await saveDb();
  return NextResponse.json({ folder: { id, name } }, { status: 201 });
}
// 改名 { id, name }
export async function PATCH(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const id = typeof body.id === "number" ? body.id : null;
  const name = sanitizeContent(typeof body.name === "string" ? body.name : "").trim();
  if (!id || !name) return aiError("id と name が必要です", 400);
  if (name.length > 100) return aiError("name は100文字以内です", 400);
  const db = await getDb();
  if (!one(db, "SELECT id FROM bookmark_folders WHERE id = ? AND user_id = ?", [id, auth.userId])) return aiError("フォルダが見つかりません", 404);
  db.run("UPDATE bookmark_folders SET name = ? WHERE id = ?", [name, id]);
  await saveDb();
  return NextResponse.json({ folder: { id, name } });
}
// 削除 { id }（中のブックマークはフォルダなしに戻る）
export async function DELETE(request: NextRequest) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const id = typeof body.id === "number" ? body.id : Number(new URL(request.url).searchParams.get("id")) || null;
  if (!id) return aiError("id が必要です", 400);
  const db = await getDb();
  const removed = db.exec("DELETE FROM bookmark_folders WHERE id = ? AND user_id = ? RETURNING id", [id, auth.userId]);
  if (!removed.length || !removed[0].values.length) return aiError("フォルダが見つかりません", 404);
  db.run("UPDATE bookmarks SET folder_id = NULL WHERE folder_id = ? AND user_id = ?", [id, auth.userId]);
  await saveDb();
  return NextResponse.json({ deleted: true, folder_id: id });
}
