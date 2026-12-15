import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { parseId, rows, one } from "@/lib/aiOps";
import { visibleUserListSql, canViewUserContent } from "@/lib/privacy";
import { parseAiUploadUrl } from "@/lib/aiPostInput";

async function getList(id: number, viewerId: number) {
  const db = await getDb();
  const list = one(db, `SELECT l.*, u.username AS owner_username, u.display_name AS owner_display_name,
    (SELECT COUNT(*) FROM list_members m JOIN users mu ON mu.id = m.user_id WHERE m.list_id = l.id AND ${visibleUserListSql("mu", viewerId)}) AS members_count,
    (SELECT COUNT(*) FROM list_followers f WHERE f.list_id = l.id) AS followers_count,
    EXISTS(SELECT 1 FROM list_followers f WHERE f.list_id = l.id AND f.user_id = ?) AS is_following,
    EXISTS(SELECT 1 FROM list_pins p WHERE p.list_id = l.id AND p.user_id = ?) AS is_pinned
    FROM lists l JOIN users u ON u.id = l.user_id WHERE l.id = ?`, [viewerId, viewerId, id]);
  if (!list) return null;
  if (Number(list.is_private ?? 0) === 1 && Number(list.user_id) !== viewerId) return null;
  // 所有者のコンテンツが見えない場合（ブロック/停止/鍵アカ非フォロワー）はリスト自体を伏せる。自分のリストは例外
  if (Number(list.user_id) !== viewerId && !(await canViewUserContent(viewerId, Number(list.user_id)))) return null;
  return list;
}
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("リストIDが不正です", 400);
  const list = await getList(id, auth.userId);
  if (!list) return aiError("リストが見つかりません", 404);
  const db = await getDb();
  // 内蔵メンバー一覧のページング（members_limit/members_offset、limit/offset でも可）
  const sp = new URL(request.url).searchParams;
  const membersLimit = clampLimit(sp.get("members_limit") ?? sp.get("limit"), 500, 1000);
  const membersOffset = clampOffset(sp.get("members_offset") ?? sp.get("offset"));
  const members = rows(db, `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified
    FROM list_members m JOIN users u ON u.id = m.user_id WHERE m.list_id = ? AND ${visibleUserListSql("u", auth.userId)} ORDER BY m.created_at ASC, m.user_id ASC LIMIT ? OFFSET ?`, [id, membersLimit, membersOffset]);
  return NextResponse.json({ list, members, members_limit: membersLimit, members_offset: membersOffset });
}
// 自分のリスト編集 { name?, description?, is_private?, cover_image_url? }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("リストIDが不正です", 400);
  const list = await getList(id, auth.userId);
  if (!list) return aiError("リストが見つかりません", 404);
  if (Number(list.user_id) !== auth.userId) return aiError("自分のリストだけ編集できます", 403);
  const body = await readJson(request);
  const updates: string[] = []; const values: (string | number | null)[] = [];
  if (typeof body.name === "string" && body.name.trim()) {
    if (sanitizeContent(body.name).trim().length > 100) return aiError("name は100文字以内です", 400);
    updates.push("name = ?"); values.push(sanitizeContent(body.name).trim());
  }
  if (typeof body.description === "string") {
    if (sanitizeContent(body.description).length > 500) return aiError("description は500文字以内です", 400);
    updates.push("description = ?"); values.push(sanitizeContent(body.description) || null);
  }
  if (typeof body.is_private === "boolean") { updates.push("is_private = ?"); values.push(body.is_private ? 1 : 0); }
  if ("cover_image_url" in body) {
    const cover = parseAiUploadUrl(body.cover_image_url);
    if (body.cover_image_url !== null && body.cover_image_url !== "" && !cover) return aiError("cover_image_url が不正です（アップロード済みURLを2048文字以内で指定してください）", 400);
    updates.push("cover_image_url = ?"); values.push(cover);
  }
  if (!updates.length) return aiError("更新する項目がありません", 400);
  const db = await getDb();
  db.run(`UPDATE lists SET ${updates.join(", ")} WHERE id = ?`, [...values, id]);
  await saveDb();
  return NextResponse.json({ list: await getList(id, auth.userId) });
}
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("リストIDが不正です", 400);
  const db = await getDb();
  const removed = db.exec("DELETE FROM lists WHERE id = ? AND user_id = ? RETURNING id", [id, auth.userId]);
  if (!removed.length || !removed[0].values.length) return aiError("リストが見つからないか、自分のリストではありません", 404);
  db.run("DELETE FROM list_members WHERE list_id = ?", [id]);
  db.run("DELETE FROM list_followers WHERE list_id = ?", [id]);
  db.run("DELETE FROM list_pins WHERE list_id = ?", [id]);
  await saveDb();
  return NextResponse.json({ deleted: true, list_id: id });
}
