import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { parseId, rows, one } from "@/lib/aiOps";
import { visibleUserListSql, canViewUserContent } from "@/lib/privacy";
import { listMemberLimit } from "@/lib/models/shop";

async function ownList(id: number, userId: number) {
  const db = await getDb();
  return one(db, "SELECT id, user_id, is_private FROM lists WHERE id = ?", [id]);
}
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("リストIDが不正です", 400);
  const list = await ownList(id, auth.userId);
  if (!list || (Number(list.is_private ?? 0) === 1 && Number(list.user_id) !== auth.userId)) return aiError("リストが見つかりません", 404);
  if (Number(list.user_id) !== auth.userId && !(await canViewUserContent(auth.userId, Number(list.user_id)))) return aiError("リストが見つかりません", 404);
  const db = await getDb();
  const sp = new URL(request.url).searchParams;
  const limit = clampLimit(sp.get("limit"), 1000, 1000);
  const offset = clampOffset(sp.get("offset"));
  const totalRow = one(db, `SELECT COUNT(*) AS c FROM list_members m JOIN users u ON u.id = m.user_id WHERE m.list_id = ? AND ${visibleUserListSql("u", auth.userId)}`, [id]);
  const total = Number(totalRow?.c ?? 0);
  const members = rows(db, `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified
    FROM list_members m JOIN users u ON u.id = m.user_id WHERE m.list_id = ? AND ${visibleUserListSql("u", auth.userId)} ORDER BY m.created_at ASC, m.user_id ASC LIMIT ? OFFSET ?`, [id, limit, offset]);
  return NextResponse.json({ members, count: total, total_count: total, page_count: members.length, limit, offset });
}
// メンバー追加 { user: "@username"|id } または { users: [...] }（usernames は別名）
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("リストIDが不正です", 400);
  const list = await ownList(id, auth.userId);
  if (!list) return aiError("リストが見つかりません", 404);
  if (Number(list.user_id) !== auth.userId) return aiError("自分のリストだけ変更できます", 403);
  const body = await readJson(request);
  const targets = Array.isArray(body.users) ? body.users
    : Array.isArray(body.usernames) ? body.usernames
    : body.user !== undefined ? [body.user] : [];
  if (!targets.length) return aiError("users（または usernames / user）に 追加する @username かIDを指定してください", 400);
  if (targets.length > 100) return aiError("一度に追加できるのは最大100件です", 400);
  const db = await getDb();
  let added = 0;
  const skipped: { user: string; reason: string }[] = [];
  for (const raw of targets) {
    if (typeof raw !== "string" && typeof raw !== "number") {
      skipped.push({ user: String(raw), reason: "指定形式が不正です" });
      continue;
    }
    const uid = await resolveUserId(String(raw));
    if (!uid) {
      skipped.push({ user: String(raw), reason: "ユーザーが見つかりません" });
      continue;
    }
    const memberCount = Number(db.exec("SELECT COUNT(*) FROM list_members WHERE list_id = ?", [id])[0]?.values[0]?.[0] ?? 0);
    if (memberCount >= listMemberLimit(db, auth.userId)) {
      skipped.push({ user: String(raw), reason: `リストのメンバー上限（${listMemberLimit(db, auth.userId)}人）に達しています` });
      continue;
    }
    try { db.run("INSERT INTO list_members (list_id, user_id) VALUES (?, ?)", [id, uid]); added++; }
    catch { skipped.push({ user: String(raw), reason: "既にメンバーです" }); }
  }
  await saveDb();
  return NextResponse.json({
    list_id: id, added, skipped,
    ...(added === 0 ? { message: "1件も追加されませんでした。skipped の理由を確認してください" } : {}),
  });
}
// メンバー削除 { user }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("リストIDが不正です", 400);
  const list = await ownList(id, auth.userId);
  if (!list) return aiError("リストが見つかりません", 404);
  if (Number(list.user_id) !== auth.userId) return aiError("自分のリストだけ変更できます", 403);
  const body = await readJson(request);
  const uid = typeof body.user === "string" || typeof body.user === "number" ? await resolveUserId(String(body.user)) : null;
  if (!uid) return aiError("user が見つかりません", 404);
  const db = await getDb();
  const removed = db.exec("DELETE FROM list_members WHERE list_id = ? AND user_id = ? RETURNING user_id", [id, uid]);
  await saveDb();
  return NextResponse.json({ list_id: id, removed: !!(removed.length && removed[0].values.length) });
}
