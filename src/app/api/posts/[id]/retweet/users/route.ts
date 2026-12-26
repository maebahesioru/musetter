import { api, me, need, page, rows } from "@/lib/open";
import { canInteractWithPost, getViewerId } from "@/lib/privacy";

import { idOf, mine } from "../../history";

export const GET = api("Get retweet users error:", async (r, p, q) => {
  const { userId: u } = await me(r),
    id = idOf(p);
  need(canInteractWithPost(await getViewerId(r), id), "Post not found", 404);
  mine(u, id, "権限がありません");
  return rows(
    `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio FROM retweets r JOIN users u ON r.user_id = u.id WHERE r.post_id = ?1 AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ?2 AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?2)) ORDER BY ${q.get("sort") === "latest" ? "" : "CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ?2 AND f.following_id = u.id) THEN 0 ELSE 1 END, "}r.created_at DESC, u.id DESC LIMIT ?3 OFFSET ?4`,
    id,
    u,
    ...page(q, 100, 200),
  );
});
