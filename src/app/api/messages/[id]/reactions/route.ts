import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";


const MAX_EMOJI_LENGTH = 32;
// オブジェクトのキーとして使うため、プロトタイプを汚染する名前は受け付けない
const FORBIDDEN_EMOJI_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** リアクション絵文字の検証（型・長さ・プロトタイプキー混入の防止） */
function normalizeEmoji(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_EMOJI_LENGTH) return null;
  if (FORBIDDEN_EMOJI_KEYS.has(trimmed)) return null;
  return trimmed;
}


// メッセージのリアクションを取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const messageId = parseStrictId(id);

    if (messageId === null) {
      return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });
    }

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const db = await getDb();
    const membership = db.exec(
      `SELECT 1 FROM messages m JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id WHERE m.id = ? AND cp.user_id = ? LIMIT 1`,
      [messageId, authUser.userId]
    );
    if (membership.length === 0 || membership[0].values.length === 0) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const reactionParams = new URL(request.url).searchParams;
    const reactionLimit = parseBoundedInt(reactionParams.get("limit"), 200, 1, 200);
    const reactionOffset = parseBoundedInt(reactionParams.get("offset"), 0, 0, 1000000);
    const result = db.exec(
      `SELECT r.id, r.emoji, r.user_id, r.created_at, u.username, u.display_name, u.avatar_url
       FROM message_reactions r
       JOIN users u ON r.user_id = u.id
       WHERE r.message_id = ?
       ORDER BY r.created_at ASC, r.id ASC
       LIMIT ? OFFSET ?`,
      [messageId, reactionLimit, reactionOffset]
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const reactions = result[0].values.map((row) => ({
      id: row[0] as number,
      emoji: row[1] as string,
      user_id: row[2] as number,
      created_at: row[3] as string,
      username: row[4] as string,
      display_name: row[5] as string,
      avatar_url: row[6] as string | null,
    }));

    // 絵文字ごとにグループ化
    const grouped: Record<string, { emoji: string; count: number; users: typeof reactions }> = Object.create(null);
    reactions.forEach((r) => {
      if (!grouped[r.emoji]) {
        grouped[r.emoji] = { emoji: r.emoji, count: 0, users: [] };
      }
      grouped[r.emoji].count++;
      grouped[r.emoji].users.push(r);
    });

    return NextResponse.json(Object.values(grouped));
  } catch (error) {
    console.error("Failed to get reactions:", error);
    return NextResponse.json({ error: "Failed to get reactions" }, { status: 500 });
  }
}

// リアクションを追加
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const { id } = await params;
    const messageId = parseStrictId(id);

    if (messageId === null) {
      return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });
    }

    const body = await readJsonSafe(request);
    const { userId } = body;
    const emoji = normalizeEmoji(body.emoji);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId and emoji are required" }, { status: 400 });
    }
    if (!emoji) {
      return NextResponse.json({ error: "絵文字の形式が不正です" }, { status: 400 });
    }

    const db = await getDb();

    // メッセージが存在するか確認
    const msg = db.exec(
      `SELECT 1 FROM messages m JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id WHERE m.id = ? AND cp.user_id = ? LIMIT 1`,
      [messageId, Number(userId)]
    );
    if (msg.length === 0 || msg[0].values.length === 0) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    // 既存リアクションの有無で追加／削除を決める（DB障害をトグル扱いしない）
    const existing = db.exec(
      "SELECT id FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?",
      [messageId, Number(userId), emoji]
    );
    const alreadyReacted = existing.length > 0 && existing[0].values.length > 0;

    if (alreadyReacted) {
      db.run(
        "DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?",
        [messageId, Number(userId), emoji]
      );
      await saveDb();
      return NextResponse.json({ success: true, action: "removed" });
    }

    db.run(
      "INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)",
      [messageId, Number(userId), emoji]
    );
    await saveDb();
    return NextResponse.json({ success: true, action: "added" });
  } catch (error) {
    console.error("Failed to add reaction:", error);
    return NextResponse.json({ error: "Failed to add reaction" }, { status: 500 });
  }
}

// リアクションを削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const { id } = await params;
    const messageId = parseStrictId(id);

    if (messageId === null) {
      return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });
    }

    const body = await readJsonSafe(request);
    const { userId } = body;
    const emoji = normalizeEmoji(body.emoji);
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId and emoji are required" }, { status: 400 });
    }
    if (!emoji) {
      return NextResponse.json({ error: "絵文字の形式が不正です" }, { status: 400 });
    }

    const db = await getDb();
    const membership = db.exec(
      `SELECT 1 FROM messages m JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id WHERE m.id = ? AND cp.user_id = ? LIMIT 1`,
      [messageId, Number(userId)]
    );
    if (membership.length === 0 || membership[0].values.length === 0) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    db.run(
      "DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?",
      [messageId, userId, emoji]
    );
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to remove reaction:", error);
    return NextResponse.json({ error: "Failed to remove reaction" }, { status: 500 });
  }
}
