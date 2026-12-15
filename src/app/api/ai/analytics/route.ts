import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth } from "@/lib/aiAuth";
import { rows, one } from "@/lib/aiOps";

// 自分のアカウント全体のアナリティクス ?days=7|28|90（既定28、最大365）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const days = Math.min(365, Math.max(1, Number(new URL(request.url).searchParams.get("days")) || 28));
  const db = await getDb();
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const agg = one(db, `SELECT COUNT(*) AS posts, COALESCE(SUM(views_count),0) AS views,
      COALESCE(SUM(likes_count),0) AS likes, COALESCE(SUM(retweets_count),0) AS reposts,
      COALESCE(SUM(comments_count),0) AS replies
    FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL) AND created_at >= ?`, [auth.userId, since]);
  const followers = one(db, "SELECT COUNT(*) AS c FROM follows WHERE following_id = ?", [auth.userId]);
  let newFollowers: Record<string, unknown> | null = null;
  try { newFollowers = one(db, "SELECT COUNT(*) AS c FROM follows WHERE following_id = ? AND created_at >= ?", [auth.userId, since]); } catch { /* created_at無しスキーマ */ }
  const top = rows(db, `SELECT id, content, views_count, likes_count, retweets_count, comments_count, created_at
    FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL) AND created_at >= ?
    ORDER BY views_count DESC, likes_count DESC LIMIT 10`, [auth.userId, since]);
  const views = Number(agg?.views ?? 0);
  const engagements = Number(agg?.likes ?? 0) + Number(agg?.reposts ?? 0) + Number(agg?.replies ?? 0);
  return NextResponse.json({
    days, since,
    posts: Number(agg?.posts ?? 0), impressions: views,
    likes: Number(agg?.likes ?? 0), reposts: Number(agg?.reposts ?? 0), replies: Number(agg?.replies ?? 0),
    engagement_rate: views > 0 ? engagements / views : 0,
    followers: Number(followers?.c ?? 0), new_followers: Number(newFollowers?.c ?? 0),
    top_posts: top,
    daily_stats: rows(db, `SELECT date(created_at) AS date, COUNT(*) AS posts, COALESCE(SUM(views_count),0) AS impressions,
        COALESCE(SUM(likes_count),0) AS likes, COALESCE(SUM(retweets_count),0) AS reposts, COALESCE(SUM(comments_count),0) AS replies
      FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL) AND created_at >= ?
      GROUP BY date(created_at) ORDER BY date ASC`, [auth.userId, since]),
  });
}
