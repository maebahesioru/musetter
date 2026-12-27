import { ai, made, must, need, resolveUserId, run, saveDb, text, type In } from "@/lib/ai";
import { groupDmLimit } from "@/lib/models/shop";
import { dmBlockReason, pairs } from "@/lib/privacy";

import { notify, post, short } from "../shared";

export const POST = ai("dm", 20, (u, b: In<"members" | "content" | "group_name">) => {
  need(Array.isArray(b.members) && b.members.length, "members が必要です");
  const max = groupDmLimit(u),
    member_ids: number[] = [];
  need(b.members.length < max, `メンバーは最大${max - 1}人までです（作成者含め上限${max}人）`);
  for (const raw of b.members) {
    need(typeof raw === "string" || typeof raw === "number", "members は @username の配列です");
    const id = resolveUserId(String(raw));
    need(id, `ユーザーが見つかりません: ${String(raw)}`, 404);
    if (id !== u && !member_ids.includes(id)) member_ids.push(id);
  }
  need(member_ids.length, "有効なメンバーがいません");
  for (const id of member_ids) {
    const reason = dmBlockReason(u, id);
    need(!reason, reason ?? "", 403);
  }
  pairs(member_ids);
  const content = text(b.content),
    group_name = typeof b.group_name === "string" ? text(b.group_name) : null;
  short(content);
  need((group_name?.length ?? 0) <= 100, "group_name は100文字以内です");
  const conversation_id = must(
    "INSERT INTO conversations (is_group, group_name) VALUES (1, ?) RETURNING id",
    group_name,
  );
  for (const id of [u, ...member_ids])
    run(
      "INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)",
      conversation_id,
      id,
    );
  const message_id = content ? post(conversation_id, u, content) : null;
  saveDb();
  if (message_id) notify(member_ids, u, { conversation_id, message_id });
  return made({ conversation_id, group_name, member_ids, message_id });
});
