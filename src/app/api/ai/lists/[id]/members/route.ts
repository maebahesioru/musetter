import {
  ai,
  fail,
  need,
  page,
  read,
  resolveUserId,
  run,
  saveDb,
  seeList,
  uidOf,
  val,
  must,
  type In,
} from "@/lib/ai";
import { listMemberLimit } from "@/lib/models/shop";
import { visibleUserListSql } from "@/lib/privacy";

import { members, ownList } from "../list";

export const GET = read(
  60,
  (u, q, id) => {
    seeList(id, u);
    const p = page(q, 1000, 1000),
      list = members(id, u, p),
      count = must(
        `SELECT COUNT(*) FROM list_members m JOIN users u ON u.id = m.user_id WHERE m.list_id = ? AND ${visibleUserListSql("u", u)}`,
        id,
      );
    return {
      members: list,
      count,
      total_count: count,
      page_count: list.length,
      limit: p[0],
      offset: p[1],
    };
  },
  "リスト",
);

export const POST = ai(
  "write",
  60,
  (u, b: In<"users" | "usernames" | "user">, id) => {
    ownList(id, u);
    const targets =
        [b.users, b.usernames].find(Array.isArray) ?? (b.user !== undefined ? [b.user] : []),
      skipped: { user: string; reason: string }[] = [],
      max = listMemberLimit(u);
    need(
      targets.length,
      "users（または usernames / user）に 追加する @username かIDを指定してください",
    );
    need(targets.length <= 100, "一度に追加できるのは最大100件です");
    let added = 0;
    for (const raw of targets) {
      const user =
        typeof raw === "string" || typeof raw === "number" ? resolveUserId(String(raw)) : undefined;
      let reason =
        user === undefined
          ? "指定形式が不正です"
          : !user
            ? "ユーザーが見つかりません"
            : must("SELECT COUNT(*) FROM list_members WHERE list_id = ?", id) >= max
              ? `リストのメンバー上限（${max}人）に達しています`
              : "";
      if (!reason)
        try {
          run("INSERT INTO list_members (list_id, user_id) VALUES (?, ?)", id, user ?? null);
          added++;
        } catch {
          reason = "既にメンバーです";
        }
      if (reason) skipped.push({ user: String(raw), reason });
    }
    saveDb();
    return {
      list_id: id,
      added,
      skipped,
      ...(added ? {} : { message: "1件も追加されませんでした。skipped の理由を確認してください" }),
    };
  },
  "リスト",
);

export const DELETE = ai(
  "write",
  60,
  (u, b: In<"user">, list_id) => {
    ownList(list_id, u);
    const removed = !!val(
      "DELETE FROM list_members WHERE list_id = ? AND user_id = ? RETURNING user_id",
      list_id,
      uidOf(b.user) || fail("user が見つかりません", 404),
    );
    saveDb();
    return { list_id, removed };
  },
  "リスト",
);
