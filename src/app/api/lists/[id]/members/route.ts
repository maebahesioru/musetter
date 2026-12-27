import { listMemberLimit } from "@/lib/models/shop";
import {
  act,
  api,
  cap,
  fail,
  listOf,
  need,
  ok,
  one,
  rows,
  run,
  val,
  type In,
  must,
  isId,
} from "@/lib/open";
import { canViewUserContent, getViewerId, openSql } from "@/lib/privacy";

export const GET = api(
  "Get list members error:",
  async (r, p) => {
    const id = listOf(p),
      v = await getViewerId(r),
      l =
        one("SELECT user_id, is_private FROM lists WHERE id = ?", id) ??
        fail("List not found", 404),
      own = v === l.user_id;
    need(own || !l.is_private, "This list is private", 403);
    need(canViewUserContent(v, l.user_id), "List not found", 404);
    return rows(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio FROM list_members lm JOIN users u ON lm.user_id = u.id WHERE lm.list_id = ?${own ? "" : " AND " + openSql("u", v)} ORDER BY lm.created_at DESC`,
      id,
    );
  },
  "Failed to get members",
);

const member = ({ memberId: m }: In) => {
  need(isId(m), "memberId が不正です");
  return m;
};
const mine = (u: number, id: number) =>
  need(val("SELECT user_id FROM lists WHERE id = ?", id) === u, "Unauthorized", 403);

export const POST = act(
  "Add member error:",
  (u, b, { p }) => {
    const id = listOf(p),
      m = member(b);
    cap(
      `list-member:${u}`,
      60,
      "リストへの追加が多すぎます。しばらく待ってから再試行してください。",
      60,
    );
    need(val("SELECT 1 FROM users WHERE id = ?", m), "ユーザーが見つかりません", 404);
    mine(u, id);
    const max = listMemberLimit(u);
    need(
      !val("SELECT 1 FROM list_members WHERE list_id = ? AND user_id = ?", id, m),
      "Already a member",
    );
    need(
      must("SELECT COUNT(*) FROM list_members WHERE list_id = ?", id) < max,
      `リストのメンバーは${max}人までです`,
    );
    run("INSERT INTO list_members (list_id, user_id) VALUES (?, ?)", id, m);
    return ok();
  },
  "Failed to add member",
);

export const DELETE = act(
  "Remove member error:",
  (u, b, { p }) => {
    const id = listOf(p),
      m = member(b);
    mine(u, id);
    run("DELETE FROM list_members WHERE list_id = ? AND user_id = ?", id, m);
    return ok();
  },
  "Failed to remove member",
);
