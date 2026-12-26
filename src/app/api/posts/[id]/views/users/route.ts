import { verifyAccessToken } from "@/lib/auth";
import { api, csrf, fail, me, run, saveDbSoon, val } from "@/lib/open";
import { parseStrictId } from "@/lib/queryParams";

import { viewers } from "../../../../users/[id]/profile";
import { mine, visible } from "../../history";

export const POST = api("Record post view error:", async (r, p) => {
  csrf(r);
  const u = (await verifyAccessToken(r))?.userId;
  if (!u) return { success: false };
  const id = await visible(r, p, "Invalid ID");
  if (
    val("SELECT user_id FROM posts WHERE id = ?", id) !== u &&
    !val(
      "SELECT 1 FROM post_views WHERE post_id = ? AND viewer_user_id = ? AND viewed_at > datetime('now', '-1 hour')",
      id,
      u,
    )
  ) {
    run("INSERT INTO post_views (post_id, viewer_user_id) VALUES (?, ?)", id, u);
    saveDbSoon();
  }
  return { success: true };
});

export const GET = api("Get post viewers error:", async (r, p, q) => {
  const { userId: u } = await me(r),
    id = parseStrictId(p.id) ?? fail("Invalid post ID");
  mine(u, id, "権限がありません");
  return viewers("post_view", id, u, q);
});
