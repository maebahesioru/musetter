import { deleteUploadIfUnused } from "@/lib/cleanup";
import { createNotification } from "@/lib/models/notification";
import {
  act,
  api,
  cap,
  fail,
  listOf,
  me,
  need,
  ok,
  one,
  page,
  rows,
  run,
  saveDb,
  saveDbSoon,
  val,
  must,
  isId,
} from "@/lib/open";
import { getBlockRelatedUserIds, isBlockedBetween, isSuspendedUser } from "@/lib/privacy";
import { parseStrictId } from "@/lib/queryParams";
import { checkSpam } from "@/lib/spam";

const join = (id: number, u: number, send?: boolean) => {
  need(
    val("SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?", id, u),
    "この会話に参加していません",
    403,
  );
  const others = rows(
      "SELECT cp.user_id, u.show_read_receipts, COALESCE(cp.last_read_message_id, 0) seen FROM conversation_participants cp LEFT JOIN users u ON u.id = cp.user_id WHERE cp.conversation_id = ? AND cp.user_id != ?",
      id,
      u,
    ),
    direct = others.length < 2 || val("SELECT is_group FROM conversations WHERE id = ?", id) !== 1;
  if (direct)
    for (const o of others) {
      need(!send || !isSuspendedUser(o.user_id), "このユーザーにはメッセージを送信できません", 403);
      need(
        !isBlockedBetween(u, o.user_id),
        "ブロック関係にあるためメッセージを送信できません",
        403,
      );
    }
  return { others, direct };
};

export const GET = api(
  "Get messages error:",
  async (r, p, q) => {
    const { userId: u } = await me(r),
      id = listOf(p);
    need(parseStrictId(q.get("userId")) === u, "Unauthorized", 403);
    const { others, direct } = join(id, u),
      not = `sender_id NOT IN (${getBlockRelatedUserIds(u).join()})`,
      seen =
        val(
          "SELECT last_read_message_id FROM conversation_participants WHERE conversation_id = ? AND user_id = ?",
          id,
          u,
        ) ?? 0,
      filter = val("SELECT filter_low_quality FROM users WHERE id = ?", u),
      hidden = !others.length || others.some((o) => !o.show_read_receipts);
    const messages = rows(
      `SELECT * FROM (SELECT m.id, m.content, m.sender_id, m.is_read, m.created_at, m.image_url, u.username, u.display_name, u.avatar_url FROM messages m JOIN users u ON m.sender_id = u.id WHERE m.conversation_id = ? AND m.${not} ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?) ORDER BY created_at ASC, id ASC`,
      id,
      ...page(q, 500, 500),
    ).map((m) => {
      const own = m.sender_id === u,
        reactions = new Map<string, { emoji: string; count: number; users: object[] }>();
      for (const { emoji, ...x } of rows(
        "SELECT mr.emoji, mr.user_id, u.username, u.display_name, u.avatar_url, mr.created_at FROM message_reactions mr JOIN users u ON u.id = mr.user_id WHERE mr.message_id = ? ORDER BY mr.created_at ASC, mr.id ASC",
        m.id,
      )) {
        const g = reactions.get(emoji) ?? { emoji, count: 0, users: [] };
        g.count++;
        g.users.push(x);
        reactions.set(emoji, g);
      }
      return {
        ...m,
        is_read: own ? !hidden && others.every((o) => o.seen >= m.id) : seen >= m.id,
        is_filtered: !!filter && !own && !!m.content && checkSpam(m.content).score >= 50,
        reactions: [...reactions.values()],
      };
    });
    const latest = val(
      `SELECT MAX(id) FROM messages WHERE conversation_id = ? AND sender_id != ? AND ${not}`,
      id,
      u,
    );
    if (latest) {
      run(
        "UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?",
        latest,
        id,
        u,
      );
      if (direct)
        run(
          `UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND ${not}`,
          id,
          u,
        );
    }
    saveDbSoon();
    return messages;
  },
  "Failed to get messages",
);

export const POST = act(
  "Send message error:",
  (u, { userId, content, imageUrl }, { p }) => {
    cap(
      `message-send:${u}`,
      30,
      "メッセージの送信が多すぎます。しばらく待ってから再試行してください。",
    );
    const id = listOf(p),
      text = (v: unknown) => v == null || typeof v === "string";
    need(text(content) && text(imageUrl), "content と imageUrl は文字列で指定してください");
    need(Number(userId) === u, "Unauthorized", 403);
    const image = imageUrl?.trim() || null;
    need(content?.trim() || image, "メッセージ本文または画像が必要です");
    need(!content || content.length <= 1000, "メッセージは1000文字以内で入力してください");
    need(!image || /^\/(api\/)?uploads\//.test(image), "画像URLが不正です");
    need(!image || image.length <= 2048, "画像URLが長すぎます");
    const { others } = join(id, u, true),
      messageId = must(
        "INSERT INTO messages (conversation_id, sender_id, content, image_url) VALUES (?, ?, ?, ?) RETURNING id",
        id,
        u,
        content || "",
        image,
      );
    run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", id);
    saveDb();
    for (const o of others)
      createNotification(o.user_id, u, "dm", undefined, undefined, {
        conversation_id: id,
        message_id: messageId,
      });
    return { success: true, messageId };
  },
  "Failed to send message",
);

export const DELETE = act(
  "Delete message error:",
  (u, { userId, messageId: m }, { p }) => {
    const id = listOf(p);
    need(Number(userId) === u, "Unauthorized", 403);
    need(isId(m), "messageId が不正です");
    const { sender_id, image_url } =
      one(
        "SELECT sender_id, image_url FROM messages WHERE id = ? AND conversation_id = ?",
        m,
        id,
      ) ?? fail("Message not found", 404);
    need(sender_id === u, "Unauthorized", 403);
    run("DELETE FROM message_reactions WHERE message_id = ?", m);
    run("DELETE FROM messages WHERE id = ?", m);
    const res = ok();
    deleteUploadIfUnused(image_url);
    return res;
  },
  "Failed to delete message",
);
