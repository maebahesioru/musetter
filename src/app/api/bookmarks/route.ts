import { api, did, me, need, rows } from "@/lib/open";
import { canInteractWithPost, isBlockedBetween } from "@/lib/privacy";
import { parseDbDate } from "@/lib/utils/date";

const USER = "u.id as user_id, u.username, u.display_name, u.avatar_url";

export const GET = api("Get bookmarks error:", async (r, _, q) => {
  const { userId: u } = await me(r),
    int = (k: string, d: string) => parseInt(q.get(k) || d);
  need(int("userId", "") === u, "Unauthorized", 403);
  const page = Math.min(Math.max(1, int("page", "1") || 1), 100000),
    size = Math.min(Math.max(int("limit", "20") || 20, 1), 100),
    folder = int("folderId", "") > 0 && int("folderId", "");
  return [
    ...rows(
      `SELECT p.id, p.content, p.image_url, p.image_alt, p.likes_count, p.comments_count, p.views_count, p.retweets_count, p.created_at, ${USER}, b.created_at as bookmarked_at, b.folder_id as folder_id, 'post' as type FROM bookmarks b JOIN posts p ON b.post_id = p.id JOIN users u ON p.user_id = u.id WHERE b.user_id = ?${folder ? " AND b.folder_id = " + folder : ""}`,
      u,
    ),
    ...(folder
      ? []
      : rows(
          `SELECT c.id, c.content, c.image_url, NULL as image_alt, c.likes_count, 0 as comments_count, c.views_count, c.retweets_count, c.created_at, ${USER}, cb.created_at as bookmarked_at, NULL as folder_id, 'comment' as type, c.post_id as parent_post_id FROM comment_bookmarks cb JOIN comments c ON cb.comment_id = c.id JOIN users u ON c.user_id = u.id WHERE cb.user_id = ?`,
          u,
        )),
  ]
    .sort((a, b) => parseDbDate(b.bookmarked_at).getTime() - parseDbDate(a.bookmarked_at).getTime())
    .filter(
      (i) =>
        !isBlockedBetween(u, i.user_id) &&
        canInteractWithPost(u, "parent_post_id" in i ? i.parent_post_id : i.id),
    )
    .slice((page - 1) * size, page * size)
    .map((i) => ({
      ...i,
      isLiked: did(u, "like", i.id, i.type),
      isBookmarked: true,
      isRetweeted: did(u, "retweet", i.id, i.type),
    }));
});
