import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { sanitizeContent } from "@/lib/sanitize";
import { createNotification } from "@/lib/models/notification";

// DM一覧、または ?with=@username でその相手との履歴
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  const withUser = searchParams.get("with");
  if (withUser) {
    const targetId = await resolveUserId(withUser);
    if (!targetId) return aiError("ユーザーが見つかりません", 404);
    const conv = db.exec(
      `SELECT c.id FROM conversations c
       JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = ?
       JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = ?
       WHERE COALESCE(c.is_group,0) = 0 LIMIT 1`,
      [auth.userId, targetId]
    );
    if (!conv.length || !conv[0].values.length) return NextResponse.json({ conversation_id: null, messages: [] });
    const conversationId = Number(conv[0].values[0][0]);
    const limit = clampLimit(searchParams.get("limit"), 50, 500);
    const r = db.exec(
      `SELECT m.id, m.sender_id, u.username AS sender_username, m.content, m.image_url, m.created_at
       FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?`,
      [conversationId, limit, clampOffset(searchParams.get("offset"))]
    );
    const messages = (r.length ? r[0].values.map((row) => {
      const obj: Record<string, unknown> = {};
      r[0].columns.forEach((col, i) => { obj[col] = row[i]; });
      return obj;
    }) : []).reverse();
    // 既読位置を進める
    const maxId = messages.length ? Number((messages[messages.length - 1] as { id: number }).id) : 0;
    if (maxId) {
      db.run("UPDATE conversation_participants SET last_read_message_id = MAX(COALESCE(last_read_message_id,0), ?) WHERE conversation_id = ? AND user_id = ?", [maxId, conversationId, auth.userId]);
      await saveDb();
    }
    return NextResponse.json({ conversation_id: conversationId, messages });
  }
  const r = db.exec(
    `SELECT c.id AS conversation_id, c.updated_at, COALESCE(c.is_group,0) AS is_group, c.group_name,
            (SELECT m.content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
            (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message_at,
            (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.id > COALESCE(cp.last_read_message_id,0)) AS unread_count
     FROM conversations c JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
     ORDER BY c.updated_at DESC, c.id DESC LIMIT ? OFFSET ?`,
    [auth.userId, auth.userId, clampLimit(searchParams.get("limit"), 50, 200), clampOffset(searchParams.get("offset"))]
  );
  const conversations = [];
  if (r.length) {
    for (const row of r[0].values) {
      const participants = db.exec(
        `SELECT u.id, u.username, u.display_name, u.avatar_url FROM conversation_participants cp
         JOIN users u ON u.id = cp.user_id WHERE cp.conversation_id = ? AND cp.user_id != ?`,
        [Number(row[0]), auth.userId]
      );
      conversations.push({
        id: Number(row[0]), updated_at: row[1], is_group: Number(row[2]) === 1, group_name: row[3],
        last_message: row[4], last_message_at: row[5], unread_count: Number(row[6]),
        participants: participants.length ? participants[0].values.map((p) => ({ id: Number(p[0]), username: p[1], display_name: p[2], avatar_url: p[3] })) : [],
      });
    }
  }
  return NextResponse.json({ conversations });
}

// DM送信 { to: "@username" | user_id, content?, image_url? }
// content/image_url 無しなら1対1会話の作成（既存なら取得）だけ行う（UIの会話作成相当）
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "dm", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  const imageUrl = typeof body.image_url === "string" && body.image_url.startsWith("/api/uploads/") ? body.image_url : null;
  if (body.image_url !== undefined && body.image_url !== null && body.image_url !== "" && !imageUrl) return aiError("image_url が不正です", 400);
  if (content.length > 2000) return aiError("content は2000文字以内です", 400);
  const toRaw = typeof body.to === "string" ? body.to : typeof body.to_user_id === "number" ? String(body.to_user_id) : "";
  const targetId = toRaw ? await resolveUserId(toRaw) : null;
  if (!targetId) return aiError("送信先ユーザーが見つかりません（to: \"@username\"）", 404);
  if (targetId === auth.userId) return aiError("自分自身にはDMできません", 400);
  const db = await getDb();
  const targetRow = db.exec("SELECT COALESCE(dm_setting,'everyone') FROM users WHERE id = ?", [targetId]);
  const dmSetting = targetRow.length && targetRow[0].values.length ? String(targetRow[0].values[0][0]) : "everyone";
  if (dmSetting === "none") return aiError("相手はDMを受け付けていません", 403);
  if (dmSetting === "following") {
    const followsMe = db.exec("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1", [targetId, auth.userId]);
    if (!followsMe.length || !followsMe[0].values.length) return aiError("相手はフォロー中のMuseからのDMのみ受け付けています", 403);
  }
  const blocked = db.exec(
    "SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?) LIMIT 1",
    [auth.userId, targetId, targetId, auth.userId]
  );
  if (blocked.length && blocked[0].values.length) return aiError("ブロック関係のためDMできません", 403);
  let conversationId: number;
  let created = false;
  const conv = db.exec(
    `SELECT c.id FROM conversations c
     JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = ?
     JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = ?
     WHERE COALESCE(c.is_group,0) = 0 LIMIT 1`,
    [auth.userId, targetId]
  );
  if (conv.length && conv[0].values.length) {
    conversationId = Number(conv[0].values[0][0]);
  } else {
    created = true;
    db.run("INSERT INTO conversations (is_group) VALUES (0)");
    conversationId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
    db.run("INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?), (?, ?)", [conversationId, auth.userId, conversationId, targetId]);
  }
  if (!content && !imageUrl) {
    if (created) await saveDb();
    return NextResponse.json(
      { conversation_id: conversationId, conversation: { id: conversationId, is_group: false, to_user_id: targetId }, created, message: null },
      { status: created ? 201 : 200 }
    );
  }
  db.run("INSERT INTO messages (conversation_id, sender_id, content, image_url) VALUES (?, ?, ?, ?)", [conversationId, auth.userId, content, imageUrl]);
  const messageId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  db.run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [conversationId]);
  db.run("UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?", [messageId, conversationId, auth.userId]);
  await saveDb();
  await createNotification(targetId, auth.userId, "dm", undefined, undefined, { data: { conversation_id: conversationId, message_id: messageId } });
  return NextResponse.json({ message: { id: messageId, conversation_id: conversationId, to_user_id: targetId, content, image_url: imageUrl } }, { status: 201 });
}
