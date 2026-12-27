import {
  api,
  claim,
  fail,
  me,
  need,
  ok,
  page,
  rows,
  run,
  saveDb,
  str,
  val,
  type Params,
  type In,
} from "@/lib/open";
import { parseStrictId } from "@/lib/queryParams";

const idOf = (p: Params) => parseStrictId(p.id) ?? fail("Invalid message ID"),
  REACTION = "FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?";
const see = (id: number, u: number) =>
  need(
    val(
      "SELECT 1 FROM messages m JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id WHERE m.id = ? AND cp.user_id = ?",
      id,
      u,
    ),
    "Message not found",
    404,
  );
const emojiOf = (b: In<"emoji">, id: number, u: number) => {
  const emoji = str(b.emoji).trim();
  need(
    emoji && emoji.length <= 32 && !/^(__proto__|constructor|prototype)$/.test(emoji),
    "絵文字の形式が不正です",
  );
  see(id, u);
  return emoji;
};

export const GET = api(
  "Failed to get reactions:",
  async (r, p, q) => {
    const id = idOf(p),
      groups = new Map<string, { emoji: string; count: number; users: object[] }>();
    see(id, (await me(r)).userId);
    for (const x of rows(
      "SELECT r.id, r.emoji, r.user_id, r.created_at, u.username, u.display_name, u.avatar_url FROM message_reactions r JOIN users u ON r.user_id = u.id WHERE r.message_id = ? ORDER BY r.created_at ASC, r.id ASC LIMIT ? OFFSET ?",
      id,
      ...page(q, 200, 200),
    )) {
      const g = groups.get(x.emoji) ?? { emoji: x.emoji, count: 0, users: [] };
      g.count++;
      g.users.push(x);
      groups.set(x.emoji, g);
    }
    return [...groups.values()];
  },
  "Failed to get reactions",
);

export const POST = claim(
  "Failed to add reaction:",
  (u, b: In<"emoji">, { id }) => {
    const emoji = emojiOf(b, id, u),
      had = val("SELECT 1 " + REACTION, id, u, emoji);
    run(
      had
        ? "DELETE " + REACTION
        : "INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)",
      id,
      u,
      emoji,
    );
    saveDb();
    return { success: true, action: had ? "removed" : "added" };
  },
  "Failed to add reaction",
  idOf,
);

export const DELETE = claim(
  "Failed to remove reaction:",
  (u, b: In<"emoji">, { id }) => {
    run("DELETE " + REACTION, id, u, emojiOf(b, id, u));
    return ok();
  },
  "Failed to remove reaction",
  idOf,
);
