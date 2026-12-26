import { verifyAccessToken } from "@/lib/auth";
import { api, did, fail, listOf, need, one, page, rows } from "@/lib/open";
import { canViewUserContent, getViewerId, openSql } from "@/lib/privacy";

export const GET = api(
  "Get list posts error:",
  async (r, p, q) => {
    const id = listOf(p),
      { user_id: owner, is_private } =
        one("SELECT user_id, is_private FROM lists WHERE id = ?", id) ??
        fail("List not found", 404);
    need(
      !is_private || (await verifyAccessToken(r))?.userId === owner,
      "This list is private",
      403,
    );
    const v = await getViewerId(r);
    need(canViewUserContent(v, owner), "List not found", 404);
    return rows(
      `SELECT p.id, p.user_id, p.content, p.image_url, p.image_alt, p.created_at, p.likes_count, p.comments_count, p.views_count, p.retweets_count, u.username, u.display_name, u.avatar_url FROM posts p JOIN users u ON p.user_id = u.id WHERE p.user_id IN (SELECT user_id FROM list_members WHERE list_id = ?) AND (p.is_published = 1 OR p.is_published IS NULL) AND ${openSql("u", v)} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
      id,
      ...page(q, 50, 100),
    ).map((x) =>
      v
        ? {
            ...x,
            isLiked: did(v, "like", x.id),
            isBookmarked: did(v, "bookmark", x.id),
            isRetweeted: did(v, "retweet", x.id),
          }
        : x,
    );
  },
  "Failed to get posts",
);
