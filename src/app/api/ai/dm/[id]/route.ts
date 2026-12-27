import {
  ai,
  fail,
  made,
  need,
  num,
  one,
  page,
  read,
  resolveUserId,
  rows,
  run,
  saveDb,
  text,
  upload,
  val,
} from "@/lib/ai";
import { must, type In } from "@/lib/ai";
import { deleteUnusedUploads, deleteUploadIfUnused, purgeConversations } from "@/lib/cleanup";
import { groupDmLimit } from "@/lib/models/shop";
import { dmBlockReason, isBlockedBetween } from "@/lib/privacy";

import {
  history,
  isGroup,
  member,
  notify,
  others,
  people,
  post,
  short,
  unblocked,
  LATEST,
  MESSAGE,
} from "../shared";

const COUNT = "SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = ?";

export const GET = read(
  120,
  (u, q, id) => {
    member(id, u);
    unblocked(id, u, "ブロック関係にあるためメッセージを表示できません");
    const messages = history(
      id,
      u,
      rows(
        `SELECT ${MESSAGE}, u.username, u.display_name, u.avatar_url, m.content, m.image_url, m.is_read, ${LATEST}`,
        id,
        ...page(q, 50, 500),
      ),
    );
    return {
      conversation_id: id,
      is_group: isGroup(id),
      group_name: val("SELECT group_name FROM conversations WHERE id = ?", id) ?? null,
      participants: people(id),
      messages,
      reactions: rows(
        "SELECT r.message_id, r.user_id, r.emoji FROM message_reactions r JOIN messages m ON m.id = r.message_id WHERE m.conversation_id = ?",
        id,
      ),
    };
  },
  "会話",
);

export const POST = ai(
  "dm",
  30,
  (u, b: In<"content" | "image_url">, conversation_id) => {
    member(conversation_id, u);
    const content = text(b.content),
      image_url = upload(b.image_url),
      to = others(conversation_id, u),
      group = isGroup(conversation_id);
    need(content || image_url, "content か image_url が必要です");
    short(content);
    for (const o of to) {
      const reason = group
        ? isBlockedBetween(u, o) && "ブロック関係の相手が参加しているため送信できません"
        : dmBlockReason(u, o);
      need(!reason, reason || "", 403);
    }
    const id = post(conversation_id, u, content, image_url);
    saveDb();
    notify(to, u, { conversation_id, message_id: id });
    return made({ message: { id, conversation_id, content, image_url } });
  },
  "会話",
);

export const DELETE = ai(
  "write",
  30,
  (u, b: In<"leave" | "message_id">, conversation_id) => {
    member(conversation_id, u);
    if (b.leave === true) {
      need(isGroup(conversation_id), "1対1の会話からは退出できません（グループDMのみ）");
      run(
        "DELETE FROM message_reactions WHERE user_id = ? AND message_id IN (SELECT id FROM messages WHERE conversation_id = ?)",
        u,
        conversation_id,
      );
      run(
        "DELETE FROM conversation_participants WHERE conversation_id = ? AND user_id = ?",
        conversation_id,
        u,
      );
      const images = val(COUNT, conversation_id) ? [] : purgeConversations("= " + conversation_id);
      run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", conversation_id);
      saveDb();
      deleteUnusedUploads(images);
      return { left: true, conversation_id };
    }
    const message_id = num(b.message_id);
    need(message_id, "message_id か leave:true が必要です");
    const { image_url } =
      one(
        "DELETE FROM messages WHERE id = ? AND conversation_id = ? AND sender_id = ? RETURNING image_url",
        message_id,
        conversation_id,
        u,
      ) ?? fail("メッセージが見つからないか、自分のメッセージではありません", 404);
    run("DELETE FROM message_reactions WHERE message_id = ?", message_id);
    saveDb();
    deleteUploadIfUnused(image_url);
    return { deleted: true, message_id };
  },
  "会話",
);

export const PATCH = ai(
  "write",
  30,
  (u, b: In<"group_name" | "add_members">, conversation_id) => {
    member(conversation_id, u);
    need(isGroup(conversation_id), "グループDMではありません");
    const named = typeof b.group_name === "string",
      group_name = text(b.group_name) || null,
      added: number[] = [];
    need((group_name?.length ?? 0) <= 100, "group_name は100文字以内です");
    if (Array.isArray(b.add_members)) {
      const max = groupDmLimit(u),
        left = Math.max(0, max - must<number>(COUNT, conversation_id)),
        current = others(conversation_id, 0);
      need(left, `グループDMの参加上限（${max}人）に達しています`);
      need(b.add_members.length <= left, `追加できるのはあと${left}人までです（上限${max}人）`);
      const add: number[] = [];
      for (const raw of b.add_members) {
        const id = resolveUserId(String(raw));
        need(id, `ユーザーが見つかりません: ${String(raw)}`, 404);
        if (id === u || current.includes(id) || add.includes(id)) continue;
        const reason = dmBlockReason(u, id);
        need(!reason, reason ?? "", 403);
        for (const other of [...current, ...add])
          need(
            !isBlockedBetween(id, other),
            "ブロック関係にあるユーザー同士は同じグループに追加できません",
            403,
          );
        add.push(id);
      }
      for (const id of add)
        try {
          run(
            "INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)",
            conversation_id,
            id,
          );
          added.push(id);
        } catch {}
    }
    if (named)
      run("UPDATE conversations SET group_name = ? WHERE id = ?", group_name, conversation_id);
    need(added.length || named, "add_members か group_name が必要です");
    saveDb();
    notify(added, u, { conversation_id });
    return {
      conversation_id,
      added_member_ids: added,
      group_name,
      participants: people(conversation_id),
    };
  },
  "会話",
);
