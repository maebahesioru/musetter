import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset, resolveUserId } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { parseId, rows, one } from "@/lib/aiOps";
import { groupDmLimit } from "@/lib/models/shop";
import { dmBlockReason, isBlockedBetween } from "@/lib/privacy";
import { createNotification } from "@/lib/models/notification";
import { parseAiUploadUrl } from "@/lib/aiPostInput";

async function participant(conversationId: number, userId: number) {
  const db = await getDb();
  return one(db, "SELECT 1 AS x FROM conversation_participants WHERE conversation_id = ? AND user_id = ?", [conversationId, userId]);
}
// 1対1でブロック関係にある相手との会話か（グループDMは対象外）
async function isBlockedDirectConversation(conversationId: number, userId: number): Promise<boolean> {
  const db = await getDb();
  const conv = one(db, "SELECT COALESCE(is_group,0) AS is_group FROM conversations WHERE id = ?", [conversationId]);
  if (!conv || Number(conv.is_group) === 1) return false;
  const others = rows(db, "SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ?", [conversationId, userId]);
  for (const o of others) {
    if (await isBlockedBetween(userId, Number(o.user_id))) return true;
  }
  return false;
}
// 会話履歴（既読化込み）
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("会話IDが不正です", 400);
  if (!(await participant(id, auth.userId))) return aiError("会話が見つかりません", 404);
  // 1対1でブロック関係なら履歴を見せず、既読も進めない（UI版と同等）
  if (await isBlockedDirectConversation(id, auth.userId)) return aiError("ブロック関係にあるためメッセージを表示できません", 403);
  const db = await getDb();
  const { searchParams } = new URL(request.url);
  const limit = clampLimit(searchParams.get("limit"), 50, 500);
  const messages = rows(db, `SELECT m.id, m.sender_id, u.username AS sender_username, u.username, u.display_name, u.avatar_url,
      m.content, m.image_url, m.is_read, m.created_at
    FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.conversation_id = ?
    ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?`, [id, limit, clampOffset(searchParams.get("offset"))]).reverse();
  const reactions = rows(db, `SELECT r.message_id, r.user_id, r.emoji FROM message_reactions r
    JOIN messages m ON m.id = r.message_id WHERE m.conversation_id = ?`, [id]);
  const participants = rows(db, `SELECT u.id, u.username, u.display_name, u.avatar_url
    FROM conversation_participants cp JOIN users u ON u.id = cp.user_id WHERE cp.conversation_id = ?`, [id]);
  const maxId = messages.length ? Number(messages[messages.length - 1].id) : 0;
  if (maxId) {
    db.run("UPDATE conversation_participants SET last_read_message_id = MAX(COALESCE(last_read_message_id,0), ?) WHERE conversation_id = ? AND user_id = ?", [maxId, id, auth.userId]);
    await saveDb();
  }
  const conv = one(db, "SELECT COALESCE(is_group,0) AS is_group, group_name FROM conversations WHERE id = ?", [id]);
  return NextResponse.json({
    conversation_id: id,
    is_group: Number(conv?.is_group ?? 0) === 1,
    group_name: conv?.group_name ?? null,
    participants, messages, reactions,
  });
}
// 会話へ送信 { content?, image_url? }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "dm", 30);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("会話IDが不正です", 400);
  if (!(await participant(id, auth.userId))) return aiError("会話が見つかりません", 404);
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  const imageUrl = parseAiUploadUrl(body.image_url);
  if (body.image_url !== undefined && body.image_url !== null && body.image_url !== "" && !imageUrl) return aiError("image_url が不正です（アップロード済みURLを2048文字以内で指定してください）", 400);
  if (!content && !imageUrl) return aiError("content か image_url が必要です", 400);
  if (content.length > 2000) return aiError("content は2000文字以内です", 400);
  const db = await getDb();
  // 既存会話でもブロック/dm_settingを再検査する（1対1は相手、グループはブロック相手が居れば不可）
  const conv = one(db, "SELECT COALESCE(is_group,0) AS is_group FROM conversations WHERE id = ?", [id]);
  const others = rows(db, "SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ?", [id, auth.userId]);
  if (Number(conv?.is_group ?? 0) !== 1) {
    for (const o of others) {
      const reason = await dmBlockReason(auth.userId, Number(o.user_id));
      if (reason) return aiError(reason, 403);
    }
  } else {
    for (const o of others) {
      if (await isBlockedBetween(auth.userId, Number(o.user_id))) return aiError("ブロック関係の相手が参加しているため送信できません", 403);
    }
  }
  db.run("INSERT INTO messages (conversation_id, sender_id, content, image_url) VALUES (?, ?, ?, ?)", [id, auth.userId, content, imageUrl]);
  const messageId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  db.run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
  db.run("UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?", [messageId, id, auth.userId]);
  await saveDb();
  // DM受信通知（同一送信者から1時間に1件まで抑制）
  for (const o of others) {
    await createNotification(Number(o.user_id), auth.userId, "dm", undefined, undefined, { data: { conversation_id: id, message_id: messageId } });
  }
  return NextResponse.json({ message: { id: messageId, conversation_id: id, content, image_url: imageUrl } }, { status: 201 });
}
// 自分のメッセージ削除 { message_id } / 会話から退出 { leave: true }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("会話IDが不正です", 400);
  if (!(await participant(id, auth.userId))) return aiError("会話が見つかりません", 404);
  const body = await readJson(request);
  const db = await getDb();
  if (body.leave === true) {
    const conv = one(db, "SELECT COALESCE(is_group,0) AS is_group FROM conversations WHERE id = ?", [id]);
    if (!conv || Number(conv.is_group) !== 1) return aiError("1対1の会話からは退出できません（グループDMのみ）", 400);
    try { db.run("DELETE FROM message_reactions WHERE user_id = ? AND message_id IN (SELECT id FROM messages WHERE conversation_id = ?)", [auth.userId, id]); } catch { /* 無し */ }
    db.run("DELETE FROM conversation_participants WHERE conversation_id = ? AND user_id = ?", [id, auth.userId]);
    const remaining = one(db, "SELECT COUNT(*) AS c FROM conversation_participants WHERE conversation_id = ?", [id]);
    if (Number(remaining?.c ?? 0) === 0) {
      db.run("DELETE FROM messages WHERE conversation_id = ?", [id]);
      db.run("DELETE FROM conversations WHERE id = ?", [id]);
    } else {
      db.run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
    }
    await saveDb();
    return NextResponse.json({ left: true, conversation_id: id });
  }
  const messageId = typeof body.message_id === "number" ? body.message_id : null;
  if (!messageId) return aiError("message_id か leave:true が必要です", 400);
  const removed = db.exec("DELETE FROM messages WHERE id = ? AND conversation_id = ? AND sender_id = ? RETURNING id", [messageId, id, auth.userId]);
  if (!removed.length || !removed[0].values.length) return aiError("メッセージが見つからないか、自分のメッセージではありません", 404);
  await saveDb();
  return NextResponse.json({ deleted: true, message_id: messageId });
}

// グループDMのメンバー追加・名前変更 { add_members?: ["@a"], group_name?: string }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "write", 30);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("会話IDが不正です", 400);
  if (!(await participant(id, auth.userId))) return aiError("会話が見つかりません", 404);
  const body = await readJson(request);
  const db = await getDb();
  const conv = one(db, "SELECT COALESCE(is_group,0) AS is_group FROM conversations WHERE id = ?", [id]);
  if (!conv || Number(conv.is_group) !== 1) return aiError("グループDMではありません", 400);
  // group_name も含め全検証を mutation 前に完了させる（エラーなのに追加が残る非原子性を防ぐ）
  let groupName: string | null = null;
  if (typeof body.group_name === "string") {
    if (sanitizeContent(body.group_name).length > 100) return aiError("group_name は100文字以内です", 400);
    groupName = sanitizeContent(body.group_name) || null;
  }
  const added: number[] = [];
  if (Array.isArray(body.add_members)) {
    // 参加上限（通常50人、group_dm_plus 特典時は100人）を超えて追加しない
    const current = one(db, "SELECT COUNT(*) AS c FROM conversation_participants WHERE conversation_id = ?", [id]);
    const remaining = Math.max(0, groupDmLimit(db, auth.userId) - Number(current?.c ?? 0));
    if (remaining === 0) return aiError(`グループDMの参加上限（${groupDmLimit(db, auth.userId)}人）に達しています`, 400);
    if (body.add_members.length > remaining) return aiError(`追加できるのはあと${remaining}人までです（上限${groupDmLimit(db, auth.userId)}人）`, 400);
    const existingIds = rows(db, "SELECT user_id FROM conversation_participants WHERE conversation_id = ?", [id]).map((r) => Number(r.user_id));
    const toAdd: number[] = [];
    for (const raw of body.add_members) {
      const uid = await resolveUserId(String(raw));
      if (!uid) return aiError(`ユーザーが見つかりません: ${String(raw)}`, 404);
      if (uid === auth.userId || existingIds.includes(uid) || toAdd.includes(uid)) continue;
      const reason = await dmBlockReason(auth.userId, uid);
      if (reason) return aiError(reason, 403);
      for (const otherId of [...existingIds, ...toAdd]) {
        if (await isBlockedBetween(uid, otherId)) return aiError("ブロック関係にあるユーザー同士は同じグループに追加できません", 403);
      }
      toAdd.push(uid);
    }
    for (const uid of toAdd) {
      try { db.run("INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)", [id, uid]); added.push(uid); } catch { /* 既に参加 */ }
    }
  }
  if (typeof body.group_name === "string") {
    db.run("UPDATE conversations SET group_name = ? WHERE id = ?", [groupName, id]);
  }
  if (!added.length && typeof body.group_name !== "string") return aiError("add_members か group_name が必要です", 400);
  await saveDb();
  // 追加された本人へ通知（dm種別は会話単位で1時間重複抑制される）
  for (const uid of added) {
    await createNotification(uid, auth.userId, "dm", undefined, undefined, { data: { conversation_id: id } });
  }
  const participants = rows(db, `SELECT u.id, u.username, u.display_name, u.avatar_url
    FROM conversation_participants cp JOIN users u ON u.id = cp.user_id WHERE cp.conversation_id = ?`, [id]);
  return NextResponse.json({ conversation_id: id, added_member_ids: added, group_name: groupName, participants });
}
