import { NextResponse } from "next/server";

import { fail, must, one, page, read, rows, sure } from "@/lib/ai";
import { hasActiveSubscription } from "@/lib/models/shop";
import { toDbFormat } from "@/lib/utils/date";

const WHERE =
  "FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL) AND created_at >= ?";
const sums = <V extends string>(views: V) =>
  `COUNT(*) AS posts, COALESCE(SUM(views_count),0) AS ${views}, COALESCE(SUM(likes_count),0) AS likes` as const;
const MORE =
  ", COALESCE(SUM(retweets_count),0) AS reposts, COALESCE(SUM(comments_count),0) AS replies ";

export const GET = read(60, (u, q) => {
  const days = Math.min(365, Math.max(1, Math.round(Number(q.get("days")) || 28))),
    csv = q.get("format") === "csv";
  const analytics_pro = hasActiveSubscription(u, "analytics_pro");
  if (csv && !analytics_pro) fail("CSV出力はアナリティクスPro（ショップ）が必要です", 403);
  const since = new Date(Date.now() - days * 86400000),
    from = toDbFormat(since),
    p = [u, from];
  const { views, ...a } = sure(one(`SELECT ${sums("views")}${MORE}${WHERE}`, ...p)),
    count = (w: string, ...x: typeof p) =>
      must(`SELECT COUNT(*) FROM follows WHERE ${w} = ?`, ...x);
  const followers = count("following_id", u),
    total_following = count("follower_id", u);
  let new_followers = 0;
  try {
    new_followers = count("created_at >= ? AND following_id", from, u);
  } catch {}
  const cap = analytics_pro ? 50 : 10,
    [limit, offset] = page(q, cap, cap, "top_", ""),
    top_offset = Math.min(offset, cap),
    top_limit = Math.min(limit, cap - top_offset);
  const top_posts = rows(
    `SELECT id, content, views_count, likes_count, retweets_count, comments_count, created_at ${WHERE} ORDER BY (COALESCE(likes_count,0) + COALESCE(retweets_count,0) + COALESCE(comments_count,0)) DESC, views_count DESC, created_at DESC, id DESC LIMIT ? OFFSET ?`,
    ...p,
    top_limit,
    top_offset,
  );
  const daily_stats = rows(
    `SELECT date(created_at) AS date, ${sums("impressions")}${MORE}${WHERE} GROUP BY date(created_at) ORDER BY date ASC`,
    ...p,
  );
  if (csv)
    return new NextResponse(
      [
        "date,posts,impressions,likes,reposts,replies",
        ...daily_stats.map((d) => Object.values(d).join(",")),
      ].join("\n"),
      {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=analytics.csv",
        },
      },
    );
  return {
    days,
    since: since.toISOString(),
    posts: a.posts,
    impressions: views,
    likes: a.likes,
    reposts: a.reposts,
    replies: a.replies,
    engagement_rate: views > 0 ? (a.likes + a.reposts + a.replies) / views : 0,
    followers,
    total_following,
    new_followers,
    top_posts,
    top_limit,
    top_offset,
    daily_stats,
    analytics_pro,
    ...(analytics_pro
      ? {
          hourly_stats: rows(
            `SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour, ${sums("impressions")} ${WHERE} GROUP BY hour ORDER BY hour ASC`,
            ...p,
          ),
        }
      : {}),
  };
});
