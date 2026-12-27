import { api, page, rows, self, sure, one } from "@/lib/open";
import { toDbFormat } from "@/lib/utils/date";

export const GET = api(
  "Analytics error:",
  async (r, _, q) => {
    const u = await self(r, q.get("userId")),
      period = q.get("period"),
      start = new Date();
    start.setDate(start.getDate() - (period === "7d" ? 7 : period === "90d" ? 90 : 28));
    const since = toDbFormat(start),
      from = "FROM posts WHERE user_id = ? AND created_at >= ?",
      follows = (c: "following_id" | "follower_id") =>
        `(SELECT COUNT(*) FROM follows WHERE ${c} = ${u})` as const;
    const { totalFollowers, totalFollowing, ...t } = sure(
        one(
          `SELECT COUNT(*) totalPosts, COALESCE(SUM(views_count), 0) totalImpressions, COALESCE(SUM(likes_count), 0) totalLikes, COALESCE(SUM(retweets_count), 0) totalRetweets, COALESCE(SUM(comments_count), 0) totalReplies, ${follows("following_id")} totalFollowers, ${follows("follower_id")} totalFollowing ${from}`,
          u,
          since,
        ),
      ),
      engaged = t.totalLikes + t.totalRetweets + t.totalReplies;
    return {
      ...t,
      totalFollowers,
      totalFollowing,
      engagementRate:
        t.totalImpressions > 0 ? ((engaged / t.totalImpressions) * 100).toFixed(2) + "%" : "0%",
      topPosts: rows(
        `SELECT id, content, views_count impressions, likes_count likes, retweets_count retweets, comments_count replies ${from} ORDER BY (likes_count + retweets_count + comments_count) DESC, id DESC LIMIT ? OFFSET ?`,
        u,
        since,
        ...page(q, 5, 50, "top_", ""),
      ),
      dailyStats: rows(
        `SELECT DATE(created_at) as date, SUM(views_count) as impressions, SUM(likes_count + retweets_count + comments_count) as engagements ${from} GROUP BY DATE(created_at) ORDER BY date DESC LIMIT ? OFFSET ?`,
        u,
        since,
        ...page(q, 30, 366, "daily_"),
      ),
    };
  },
  "Failed to get analytics",
);
