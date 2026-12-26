import {
  need,
  page,
  postOf,
  read,
  seePost,
  status,
  toggles,
  userColumns,
  users,
  val,
  type Row,
} from "@/lib/ai";
import { react } from "@/lib/models/reaction";
import { betFreezes } from "@/lib/models/wallet";
import { canInteractWithPost, visibleUserListSql } from "@/lib/privacy";

export const reactionStatus = (table: string, field: string) =>
  status(table + " WHERE user_id = ? AND post_id", "post_id", field);
export const reaction = (action: string, field: string, message: string, ...columns: string[]) => ({
  GET: reactionStatus(action + "s", field),
  ...toggles((u, post_id, add) => {
    postOf(post_id);
    const visible = check(u, post_id, add, message);
    need(
      !betFreezes(action, u, post_id, add),
      add && action === "like"
        ? "ベット中の投稿にはいいねできません"
        : "ベット中の投稿のいいねは解除できません",
      403,
    );
    const changed = react(action, u, post_id, add),
      after = postOf(post_id);
    return {
      post_id,
      [field]: add,
      changed,
      ...Object.fromEntries(columns.map((c) => [c, visible ? (after[c] ?? 0) : null])),
    };
  }, "投稿"),
});
export const check = (u: number, id: number, add: boolean, message: string) => {
  const visible = canInteractWithPost(u, id);
  need(!add || visible, message, 403);
  return visible;
};
export const people = (
  from: string,
  decorate = true,
  order: (u: number, latest: boolean) => string = () => "",
  extra = "",
) =>
  read(
    120,
    (u, q, id) => {
      seePost(id, u);
      const where = `${from} t JOIN users u ON u.id = t.user_id WHERE t.post_id = ? AND ${visibleUserListSql("u", u)}`;
      const list = users(
        `SELECT ${userColumns(decorate)}${extra} FROM ${where} ORDER BY ${order(u, q.get("sort") === "latest")}t.created_at DESC, t.user_id DESC LIMIT ? OFFSET ?`,
        id,
        ...page(q, 50, 200),
      );
      return counted(list, val(`SELECT COUNT(*) FROM ${where}`, id));
    },
    "投稿",
  );
export const counted = (list: Row[], count: number) => ({
  users: list,
  count,
  total_count: count,
  page_count: list.length,
});
