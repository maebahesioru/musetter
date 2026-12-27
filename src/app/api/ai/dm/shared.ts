import { must, need, rows, run, saveDb, val } from "@/lib/ai";
import { createNotification } from "@/lib/models/notification";
import { isBlockedBetween } from "@/lib/privacy";

export const people = (id: number, not = 0) =>
  rows(
    "SELECT u.id, u.username, u.display_name, u.avatar_url FROM conversation_participants cp JOIN users u ON u.id = cp.user_id WHERE cp.conversation_id = ? AND cp.user_id != ?",
    id,
    not,
  );
export const others = (id: number, u: number) =>
  rows(
    "SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ?",
    id,
    u,
  ).map((o) => o.user_id);
export const isGroup = (id: number) =>
  val("SELECT is_group FROM conversations WHERE id = ?", id) === 1;
export const member = (id: number, u: number) =>
  need(
    val("SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?", id, u),
    "会話が見つかりません",
    404,
  );
export const unblocked = (id: number, u: number, message: string) => {
  if (val("SELECT COALESCE(is_group,0) FROM conversations WHERE id = ?", id) === 0)
    for (const o of others(id, u)) need(!isBlockedBetween(u, o), message, 403);
};
export const MESSAGE = "m.id, m.sender_id, u.username AS sender_username",
  LATEST =
    "m.created_at FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.conversation_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?";
export const history = <T extends { id: number }>(id: number, u: number, list: T[]) => {
  const [latest] = list;
  if (latest) {
    run(
      "UPDATE conversation_participants SET last_read_message_id = MAX(COALESCE(last_read_message_id,0), ?) WHERE conversation_id = ? AND user_id = ?",
      latest.id,
      id,
      u,
    );
    saveDb();
  }
  return list.reverse();
};
export const notify = (
  to: number[],
  u: number,
  data: { conversation_id: number; message_id?: number },
) => {
  for (const o of to) createNotification(o, u, "dm", undefined, undefined, data);
};
export const post = (
  conversation_id: number,
  u: number,
  content: string,
  image: string | null = null,
) => {
  const id = must(
    "INSERT INTO messages (conversation_id, sender_id, content, image_url) VALUES (?, ?, ?, ?) RETURNING id",
    conversation_id,
    u,
    content,
    image,
  );
  run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", conversation_id);
  run(
    "UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?",
    id,
    conversation_id,
    u,
  );
  return id;
};
export const short = (content: string) =>
  need(content.length <= 2000, "content は2000文字以内です");
