import { entry } from "@/lib/json";
import { react } from "@/lib/models/reaction";
import { betFreezes } from "@/lib/models/wallet";
import {
  act,
  api,
  busy,
  did,
  limit,
  listOf,
  me,
  need,
  page,
  rows,
  saveDb,
  val,
  type Reaction,
} from "@/lib/open";
import { canInteractWithPost, getViewerId } from "@/lib/privacy";

import { idOf, mine } from "./history";

export const reactions = <const F extends string>(
  action: Reaction,
  flag: F,
  add: string,
  remove: string,
  status: string,
) => {
  const change = (on: boolean) =>
    act((on ? add : remove) + " error:", (u, _, { p }) => {
      const id = idOf(p);
      if (on) {
        need(val("SELECT 1 FROM posts WHERE id = ?", id), "Post not found", 404);
        if (action !== "bookmark") limit(`${action}:${u}`, 30, busy);
        need(canInteractWithPost(u, id), "この投稿には反応できません", 403);
      }
      need(
        !betFreezes(action, u, id, on),
        `ベット中の投稿にはいいね${on && action === "like" ? "" : "を解除"}できません。ベットの確定後に操作してください。`,
        409,
      );
      const quiet = !on && action === "bookmark",
        changed =
          !(on && action === "dislike" && did(u, action, id)) && react(action, u, id, on, true);
      if (quiet) saveDb();
      return { success: true, [flag]: on, ...(changed || quiet ? {} : { already: true }) };
    });
  return {
    GET: api(status + " error:", async (r, p) =>
      entry(flag, did(await getViewerId(r), action, idOf(p))),
    ),
    POST: change(true),
    DELETE: change(false),
  };
};
export const reactionUsers = (table: "likes" | "dislikes", field: string) =>
  api(`Get ${table} users error:`, async (r, p, q) => {
    const { userId } = await me(r),
      id = listOf(p);
    need(canInteractWithPost(await getViewerId(r), id), "Post not found", 404);
    mine(userId, id, "権限がありません");
    return rows(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, t.created_at ${field} FROM ${table} t JOIN users u ON u.id = t.user_id WHERE t.post_id = ? ORDER BY t.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
      id,
      ...page(q, 100, 200),
    );
  });
