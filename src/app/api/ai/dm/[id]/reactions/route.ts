import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, clampLimit, clampOffset } from "@/lib/aiAuth";
import { parseId, rows, one } from "@/lib/aiOps";
import { isBlockedBetween } from "@/lib/privacy";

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
async function check(conversationId: number, userId: number, messageId: number) {
  const db = await getDb();
  if (!one(db, "SELECT 1 AS x FROM conversation_participants WHERE conversation_id = ? AND user_id = ?", [conversationId, userId])) return null;
  return one(db, "SELECT id FROM messages WHERE id = ? AND conversation_id = ?", [messageId, conversationId]);
}
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("会話IDが不正です", 400);
  const db = await getDb();
  if (!one(db, "SELECT 1 AS x FROM conversation_participants WHERE conversation_id = ? AND user_id = ?", [id, auth.userId])) return aiError("会話が見つかりません", 404);
  if (await isBlockedDirectConversation(id, auth.userId)) return aiError("ブロック関係にあるためメッセージを表示できません", 403);
  const sp = new URL(request.url).searchParams;
  const reactions = rows(db, `SELECT r.message_id, r.user_id, u.username, r.emoji, r.created_at
    FROM message_reactions r JOIN messages m ON m.id = r.message_id JOIN users u ON u.id = r.user_id
    WHERE m.conversation_id = ? ORDER BY r.created_at ASC, r.id ASC LIMIT ? OFFSET ?`,
    [id, clampLimit(sp.get("limit"), 1000, 1000), clampOffset(sp.get("offset"))]);
  return NextResponse.json({ reactions });
}
// リアクション追加 { message_id, emoji }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("会話IDが不正です", 400);
  const body = await readJson(request);
  const messageId = typeof body.message_id === "number" ? body.message_id : null;
  const emoji = typeof body.emoji === "string" ? body.emoji.trim().slice(0, 16) : "";
  if (!messageId || !emoji) return aiError("message_id と emoji が必要です", 400);
  if (!(await check(id, auth.userId, messageId))) return aiError("メッセージが見つかりません", 404);
  // 1対1でブロック関係ならリアクション追加は不可（解除は自分の反応の後片付けとして許可）
  if (await isBlockedDirectConversation(id, auth.userId)) return aiError("ブロック関係のためリアクションできません", 403);
  const db = await getDb();
  let changed = true;
  try { db.run("INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)", [messageId, auth.userId, emoji]); }
  catch { changed = false; }
  if (changed) await saveDb();
  return NextResponse.json({ message_id: messageId, emoji, changed }, { status: changed ? 201 : 200 });
}
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const id = parseId((await params).id);
  if (!id) return aiError("会話IDが不正です", 400);
  const body = await readJson(request);
  const messageId = typeof body.message_id === "number" ? body.message_id : null;
  const emoji = typeof body.emoji === "string" ? body.emoji.trim().slice(0, 16) : "";
  if (!messageId || !emoji) return aiError("message_id と emoji が必要です", 400);
  if (!(await check(id, auth.userId, messageId))) return aiError("メッセージが見つかりません", 404);
  const db = await getDb();
  const removed = db.exec("DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ? RETURNING id", [messageId, auth.userId, emoji]);
  await saveDb();
  return NextResponse.json({ message_id: messageId, emoji, removed: !!(removed.length && removed[0].values.length) });
}
