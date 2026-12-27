import { NextResponse } from "next/server";

import {
  ai,
  fail,
  made,
  need,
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
import { dmBlockReason, isBlockedBetween } from "@/lib/privacy";

import { history, notify, people, post, short, LATEST, MESSAGE } from "./shared";

const find = (a: number, b: number) =>
  val(
    "SELECT c.id FROM conversations c JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = ? JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = ? WHERE COALESCE(c.is_group,0) = 0 LIMIT 1",
    a,
    b,
  );

export const GET = read(120, (u, q) => {
  const other = q.get("with");
  if (other) {
    const target = resolveUserId(other) || fail("ユーザーが見つかりません", 404);
    const id = target !== u && isBlockedBetween(u, target) ? null : (find(u, target) ?? null);
    return {
      conversation_id: id,
      messages: id
        ? history(
            id,
            u,
            rows(`SELECT ${MESSAGE}, m.content, m.image_url, ${LATEST}`, id, ...page(q, 50, 500)),
          )
        : [],
    };
  }
  const last = <C extends "content" | "created_at">(c: C) =>
    `(SELECT m.${c} FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message` as const;
  const list = rows(
      `SELECT c.id, c.updated_at, COALESCE(c.is_group,0) AS is_group, c.group_name, ${last("content")}, ${last("created_at")}_at, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != cp.user_id AND m.id > COALESCE(cp.last_read_message_id,0)) AS unread_count FROM conversations c JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = ? ORDER BY c.updated_at DESC, c.id DESC LIMIT ? OFFSET ?`,
      u,
      ...page(q, 50, 200),
    ),
    conversations = [];
  for (const c of list) {
    const participants = people(c.id, u),
      [partner, ...more] = participants,
      is_group = c.is_group === 1;
    if (is_group || !partner || more.length || !isBlockedBetween(u, partner.id))
      conversations.push({ ...c, is_group, participants });
  }
  return { conversations };
});

export const POST = ai("dm", 30, (u, b: In<"content" | "image_url" | "to" | "to_user_id">) => {
  const content = text(b.content),
    image_url = upload(b.image_url, "image_url が不正です");
  short(content);
  const to =
      typeof b.to === "string"
        ? b.to
        : typeof b.to_user_id === "number"
          ? String(b.to_user_id)
          : "",
    to_user_id =
      (to && resolveUserId(to)) || fail('送信先ユーザーが見つかりません（to: "@username"）', 404);
  need(to_user_id !== u, "自分自身にはDMできません");
  const reason = dmBlockReason(u, to_user_id);
  need(!reason, reason ?? "", 403);
  let conversation_id = find(u, to_user_id);
  const created = !conversation_id;
  if (!conversation_id) {
    conversation_id = must("INSERT INTO conversations (is_group) VALUES (0) RETURNING id");
    for (const id of [u, to_user_id])
      run(
        "INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)",
        conversation_id,
        id,
      );
  }
  if (!content && !image_url) {
    if (created) saveDb();
    return NextResponse.json(
      {
        conversation_id,
        conversation: { id: conversation_id, is_group: false, to_user_id },
        created,
        message: null,
      },
      { status: created ? 201 : 200 },
    );
  }
  const id = post(conversation_id, u, content, image_url);
  saveDb();
  notify([to_user_id], u, { conversation_id, message_id: id });
  return made({ message: { id, conversation_id, to_user_id, content, image_url } });
});
