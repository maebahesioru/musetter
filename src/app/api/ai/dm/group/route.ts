import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { groupDmLimit } from "@/lib/models/shop";
import { dmBlockReason, isBlockedBetween } from "@/lib/privacy";
import { createNotification } from "@/lib/models/notification";

// グループDM作成 { members: ["@a","@b"], group_name?, content? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "dm", 20);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  if (!Array.isArray(body.members) || body.members.length === 0) return aiError("members が必要です", 400);
  const dbForLimit = await getDb();
  const maxMembers = groupDmLimit(dbForLimit, auth.userId) - 1; // 作成者を含む上限
  if (body.members.length > maxMembers) return aiError(`メンバーは最大${maxMembers}人までです（作成者含め上限${groupDmLimit(dbForLimit, auth.userId)}人）`, 400);
  const memberIds: number[] = [];
  for (const raw of body.members) {
    if (typeof raw !== "string" && typeof raw !== "number") return aiError("members は @username の配列です", 400);
    const uid = await resolveUserId(String(raw));
    if (!uid) return aiError(`ユーザーが見つかりません: ${String(raw)}`, 404);
    if (uid !== auth.userId && !memberIds.includes(uid)) memberIds.push(uid);
  }
  if (!memberIds.length) return aiError("有効なメンバーがいません", 400);
  for (const uid of memberIds) {
    const reason = await dmBlockReason(auth.userId, uid);
    if (reason) return aiError(reason, 403);
  }
  for (let i = 0; i < memberIds.length; i++) {
    for (let j = i + 1; j < memberIds.length; j++) {
      if (await isBlockedBetween(memberIds[i], memberIds[j])) return aiError("ブロック関係にあるユーザー同士は同じグループに追加できません", 403);
    }
  }
  // 本文長は会話INSERT前に検証する（400 のときに空の会話だけ残る副作用を防ぐ）
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  if (content.length > 2000) return aiError("content は2000文字以内です", 400);
  const db = await getDb();
  if (typeof body.group_name === "string" && sanitizeContent(body.group_name).length > 100) return aiError("group_name は100文字以内です", 400);
  const groupName = typeof body.group_name === "string" ? sanitizeContent(body.group_name) : null;
  db.run("INSERT INTO conversations (is_group, group_name) VALUES (1, ?)", [groupName]);
  const conversationId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  for (const uid of [auth.userId, ...memberIds]) {
    db.run("INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)", [conversationId, uid]);
  }
  let messageId: number | null = null;
  if (content) {
    db.run("INSERT INTO messages (conversation_id, sender_id, content) VALUES (?, ?, ?)", [conversationId, auth.userId, content]);
    messageId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
    db.run("UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?", [messageId, conversationId, auth.userId]);
  }
  await saveDb();
  if (messageId) {
    for (const uid of memberIds) {
      await createNotification(uid, auth.userId, "dm", undefined, undefined, { data: { conversation_id: conversationId, message_id: messageId } });
    }
  }
  return NextResponse.json({ conversation_id: conversationId, group_name: groupName, member_ids: memberIds, message_id: messageId }, { status: 201 });
}
