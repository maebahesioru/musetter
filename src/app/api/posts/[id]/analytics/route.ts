import { api, fail, me, need, one } from "@/lib/open";
import { parseStrictId } from "@/lib/queryParams";

export const GET = api(
  "Analytics error:",
  async (r, p) => {
    const { userId } = await me(r),
      post =
        one(
          "SELECT p.id, p.user_id, p.content, p.views_count, p.likes_count, p.comments_count, p.retweets_count, (SELECT COUNT(*) FROM bookmarks b WHERE b.post_id = p.id) as bookmarks_count, p.created_at, u.username, u.display_name FROM posts p JOIN users u ON p.user_id = u.id WHERE p.id = ?",
          parseStrictId(p.id) ?? fail("Invalid post ID"),
        ) ?? fail("Post not found", 404),
      {
        views_count: impressions,
        likes_count: likes,
        comments_count: replies,
        retweets_count: reposts,
        bookmarks_count: bookmarks,
      } = post,
      engagements = likes + replies + reposts + bookmarks;
    need(post.user_id === userId, "権限がありません", 403);
    return {
      post,
      analytics: {
        impressions,
        engagements,
        engagementRate:
          (impressions > 0 ? ((engagements / impressions) * 100).toFixed(2) : "0.00") + "%",
        likes,
        replies,
        reposts,
        bookmarks,
      },
    };
  },
  "Failed to get analytics",
);
