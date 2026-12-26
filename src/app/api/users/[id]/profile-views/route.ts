import { verifyAccessToken } from "@/lib/auth";
import { api, csrf, listOf, me, need, run, saveDbSoon, val } from "@/lib/open";
import { isBlockedBetween } from "@/lib/privacy";

import { viewers } from "../profile";

export const POST = api("Record profile view error:", async (r, p) => {
  csrf(r);
  const u = (await verifyAccessToken(r))?.userId;
  if (!u) return { success: false };
  const id = listOf(p);
  if (
    id !== u &&
    val("SELECT 1 FROM users WHERE id = ?", id) &&
    !isBlockedBetween(u, id) &&
    !val(
      "SELECT 1 FROM profile_views WHERE profile_user_id = ? AND viewer_user_id = ? AND viewed_at > datetime('now', '-1 hour')",
      id,
      u,
    )
  ) {
    run("INSERT INTO profile_views (profile_user_id, viewer_user_id) VALUES (?, ?)", id, u);
    saveDbSoon();
  }
  return { success: true };
});

export const GET = api(
  "Get profile viewers error:",
  async (r, p, q) => {
    const { userId: u } = await me(r),
      id = listOf(p);
    need(u === id, "権限がありません", 403);
    return viewers("profile_view", id, u, q);
  },
  "Failed to get profile viewers",
);
