import { groupDmLimit } from "@/lib/models/shop";
import {
  act,
  api,
  fail,
  limit,
  me,
  need,
  one,
  rows,
  run,
  saveDb,
  str,
  val,
  must,
  type In,
  isId,
} from "@/lib/open";
import {
  getBlockRelatedUserIds,
  isBlockedBetween,
  isFollowing,
  isSuspendedUser,
  pairs,
} from "@/lib/privacy";
import { parseStrictId } from "@/lib/queryParams";
import { isValidDisplayName } from "@/lib/sanitize";

export const GET = api(
  "Get conversations error:",
  async (r, _, q) => {
    const { userId: u } = await me(r);
    need(parseStrictId(q.get("userId")) === u, "Unauthorized", 403);
    const mine =
        `FROM messages m WHERE m.conversation_id = c.id AND m.sender_id NOT IN (${getBlockRelatedUserIds(u).join()})` as const,
      last = <K extends "content" | "created_at">(k: K) =>
        `(SELECT m.${k} ${mine} ORDER BY m.created_at DESC, m.id DESC LIMIT 1)` as const;
    return rows(
      `SELECT c.id, c.updated_at, ${last("content")} as last_message, ${last("created_at")} as last_message_at, (SELECT COUNT(*) ${mine} AND m.sender_id != ?1 AND m.id > COALESCE(cp.last_read_message_id, 0)) as unread_count, c.is_group, c.group_name FROM conversations c JOIN conversation_participants cp ON c.id = cp.conversation_id WHERE cp.user_id = ?1 ORDER BY c.updated_at DESC`,
      u,
    )
      .map((c) => ({
        ...c,
        is_group: c.is_group === 1,
        group_name: c.group_name || null,
        participants: rows(
          "SELECT u.id, u.username, u.display_name, u.avatar_url FROM conversation_participants cp JOIN users u ON cp.user_id = u.id WHERE cp.conversation_id = ? AND cp.user_id != ?",
          c.id,
          u,
        ),
      }))
      .filter(({ is_group, participants: [other, ...more] }) => {
        return is_group || !other || more.length || !isBlockedBetween(u, other.id);
      });
  },
  "Failed to get conversations",
);

const open = (sql: string, name: (string | null)[], ids: number[]) => {
  const id = must(`INSERT INTO conversations ${sql} RETURNING id`, ...name);
  for (const u of ids)
    run("INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)", id, u);
  saveDb();
  return { id, conversationId: id };
};

export const POST = act(
  "Create conversation error:",
  (
    u,
    b: In<"userId" | "isGroup" | "memberIds" | "groupName" | "participantId" | "targetUserId">,
  ) => {
    limit(
      `message:${u}`,
      10,
      "メッセージの送信が多すぎます。しばらく待ってから再試行してください。",
    );
    need(Number(b.userId) === u, "Unauthorized", 403);
    const accepts = (id: number, setting: string, none: string, following: string) => {
      need(setting !== "none", none, 403);
      need(setting !== "following" || isFollowing(id, u), following, 403);
    };
    if (b.isGroup) {
      const raw = b.memberIds || [],
        max = groupDmLimit(u),
        found: number[] = [],
        name = str(b.groupName).trim();
      need(Array.isArray(raw), "memberIds は配列で指定してください");
      const ids = [...new Set(raw.map(Number).filter((v) => isId(v) && v !== u))];
      need(ids.length, "グループには自分以外のメンバーが1人以上必要です");
      need(ids.length <= max, `グループのメンバーは${max}人までです`);
      for (const id of ids) {
        const m = one("SELECT username, dm_setting FROM users WHERE id = ?", id);
        if (!m) continue;
        const at = `@${m.username} `;
        need(!isSuspendedUser(id), "指定されたユーザーにはメッセージを送信できません", 403);
        need(
          !isBlockedBetween(u, id),
          at + "とはブロック関係にあるためグループに追加できません",
          403,
        );
        accepts(
          id,
          m.dm_setting,
          at + "はメッセージを受け取らない設定です",
          at + "はフォロー中の相手からのみメッセージを受け取ります",
        );
        found.push(id);
      }
      pairs(found);
      need(found.length, "指定されたユーザーが見つかりません", 404);
      need(found.length < max, `グループのメンバーは合計${max}人までです`);
      need(
        !name || isValidDisplayName(name),
        "グループ名に使用できない文字が含まれているか、50文字を超えています",
      );
      return open("(is_group, group_name) VALUES (1, ?)", [name || null], [u, ...found]);
    }
    const raw = b.participantId || b.targetUserId,
      id = Number(raw);
    need(raw, "userId and participantId/targetUserId are required");
    need(isId(id), "送信先のユーザーIDが不正です");
    need(id !== u, "自分自身にメッセージは送信できません");
    const { is_suspended, dm_setting } =
      one("SELECT is_suspended, dm_setting FROM users WHERE id = ?", id) ??
      fail("ユーザーが見つかりません", 404);
    need(is_suspended !== 1, "ユーザーが見つかりません", 404);
    need(!isBlockedBetween(u, id), "ブロック関係にあるためメッセージを送信できません", 403);
    accepts(
      id,
      dm_setting,
      "このユーザーはメッセージを受け取らない設定です",
      "このユーザーはフォロー中の相手からのみメッセージを受け取ります",
    );
    const conversationId = val(
      "SELECT cp1.conversation_id FROM conversation_participants cp1 JOIN conversation_participants cp2 ON cp1.conversation_id = cp2.conversation_id JOIN conversations c ON cp1.conversation_id = c.id WHERE cp1.user_id = ? AND cp2.user_id = ? AND (c.is_group = 0 OR c.is_group IS NULL) AND (SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = cp1.conversation_id) = 2",
      u,
      id,
    );
    return conversationId ? { conversationId } : open("(is_group) VALUES (0)", [], [u, id]);
  },
  "Failed to create conversation",
);
