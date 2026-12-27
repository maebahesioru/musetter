import { NextResponse } from "next/server";

import { ai, need, num, page, read, rows, run, saveDb, str, val, type In } from "@/lib/ai";

import { member, unblocked } from "../../shared";

type Fields = "message_id" | "emoji";
const target = (b: In<Fields>, id: number, u: number) => {
  const message_id = num(b.message_id),
    emoji = str(b.emoji).trim().slice(0, 16);
  need(message_id && emoji, "message_id と emoji が必要です");
  need(
    val(
      "SELECT 1 FROM messages m JOIN conversation_participants p ON p.conversation_id = m.conversation_id AND p.user_id = ? WHERE m.id = ? AND m.conversation_id = ?",
      u,
      message_id,
      id,
    ),
    "メッセージが見つかりません",
    404,
  );
  return { message_id, emoji };
};

export const GET = read(
  120,
  (u, q, id) => {
    member(id, u);
    unblocked(id, u, "ブロック関係にあるためメッセージを表示できません");
    return {
      reactions: rows(
        "SELECT r.message_id, r.user_id, u.username, r.emoji, r.created_at FROM message_reactions r JOIN messages m ON m.id = r.message_id JOIN users u ON u.id = r.user_id WHERE m.conversation_id = ? ORDER BY r.created_at ASC, r.id ASC LIMIT ? OFFSET ?",
        id,
        ...page(q, 1000, 1000),
      ),
    };
  },
  "会話",
);

export const POST = ai(
  "engagement",
  60,
  (u, b: In<Fields>, id) => {
    const t = target(b, id, u);
    unblocked(id, u, "ブロック関係のためリアクションできません");
    let changed = true;
    try {
      run(
        "INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)",
        t.message_id,
        u,
        t.emoji,
      );
    } catch {
      changed = false;
    }
    if (changed) saveDb();
    return NextResponse.json({ ...t, changed }, { status: changed ? 201 : 200 });
  },
  "会話",
);

export const DELETE = ai(
  "engagement",
  60,
  (u, b: In<Fields>, id) => {
    const t = target(b, id, u),
      removed = !!val(
        "DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ? RETURNING id",
        t.message_id,
        u,
        t.emoji,
      );
    saveDb();
    return { ...t, removed };
  },
  "会話",
);
