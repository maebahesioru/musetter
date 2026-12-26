import { claim, listOf, need, run, saveDb, toggle, val } from "@/lib/open";
import { seeList } from "@/lib/privacy";

export const POST = claim(
  "Follow list error:",
  (u, _, { id }) => {
    seeList(id, u);
    toggle("list_followers", "list_id", u, id, true);
    return { success: true, following: true };
  },
  "Failed to follow list",
  listOf,
);

export const DELETE = claim(
  "Unfollow list error:",
  (u, _, { id }) => {
    need(val("SELECT 1 FROM lists WHERE id = ?", id), "リストが見つかりません", 404);
    run("DELETE FROM list_followers WHERE list_id = ? AND user_id = ?", id, u);
    saveDb();
    return { success: true, following: false };
  },
  "Failed to unfollow list",
  listOf,
);
