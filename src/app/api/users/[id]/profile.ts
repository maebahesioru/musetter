import type { NextRequest } from "next/server";

import { fail, me, need, page, rows, type In, must, type Params } from "@/lib/open";
import { canViewUserContent, getViewerId, isBlockedBetween } from "@/lib/privacy";
import { parseStrictId } from "@/lib/queryParams";

export const idOf = (p: Params) => parseStrictId(p.id) ?? fail("Invalid user ID");
export const profile = async (
  r: NextRequest,
  p: Params,
  message = "Invalid ID",
  blocked = "このアカウントは表示できません",
) => {
  const id = parseStrictId(p.id) ?? fail(message),
    v = await getViewerId(r);
  need(!isBlockedBetween(v, id), blocked, 403);
  need(canViewUserContent(v, id), "このアカウントは非公開です", 403);
  return [id, v] as const;
};
export const own = async (r: NextRequest, p: Params) => {
  const { userId } = await me(r),
    id = idOf(p);
  need(userId === id, "Unauthorized", 403);
  return id;
};
export const stats = (u: number) => ({
  followingCount: must("SELECT COUNT(*) FROM follows WHERE follower_id = ?", u),
  followersCount: must("SELECT COUNT(*) FROM follows WHERE following_id = ?", u),
});
export const viewers = (table: string, id: number, u: number, q: In) =>
  rows(
    `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, MAX(pv.viewed_at) as last_viewed_at, COUNT(*) as view_count FROM ${table}s pv JOIN users u ON u.id = pv.viewer_user_id WHERE pv.${table === "post_view" ? "post" : "profile_user"}_id = ?1 AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ?2 AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?2)) GROUP BY pv.viewer_user_id ORDER BY last_viewed_at DESC, pv.viewer_user_id DESC LIMIT ?3 OFFSET ?4`,
    id,
    u,
    ...page(q, 100, 200),
  );
