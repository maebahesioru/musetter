import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { groupDmLimit } from "@/lib/models/shop";

// グループDM作成 { members: ["@a","@b"], group_name?, content? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "dm", 20);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  if (!Array.isArray(body.members) || body.members.length === 0) return aiError("members が必要です", 400);
  const dbForLimit = await getDb();
  const maxMembers = groupDmLimit(dbForLimit, auth.userId) - 1; // 作成者を含む上限
  const memberIds: number[] = [];
  for (const raw of body.members.slice(0, maxMembers)) {
    if (typeof raw !== "string" && typeof raw !== "number") continue;
    const uid = await resolveUserId(String(raw));
    if (uid && uid !== auth.userId && !memberIds.includes(uid)) memberIds.push(uid);
  }
  if (!memberIds.length) return aiError("有効なメンバーがいません", 400);
  // 本文長は会話INSERT前に検証する（400 のときに空の会話だけ残る副作用を防ぐ）
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  if (content.length > 2000) return aiError("content は2000文字以内です", 400);
  const db = await getDb();
  const groupName = typeof body.group_name === "string" ? sanitizeContent(body.group_name).slice(0, 100) : null;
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
  return NextResponse.json({ conversation_id: conversationId, group_name: groupName, member_ids: memberIds, message_id: messageId }, { status: 201 });
}
