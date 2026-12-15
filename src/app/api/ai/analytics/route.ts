import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { rows, one } from "@/lib/aiOps";
import { aiError } from "@/lib/aiAuth";
import { hasActiveSubscription } from "@/lib/models/shop";
import { toDbFormat } from "@/lib/utils/date";

// 自分のアカウント全体のアナリティクス ?days=7|28|90（既定28、最大365）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const sp = new URL(request.url).searchParams;
  const days = Math.min(365, Math.max(1, Math.round(Number(sp.get("days")) || 28)));
  const db = await getDb();
  const isPro = hasActiveSubscription(db, auth.userId, "analytics_pro");
  if (sp.get("format") === "csv" && !isPro) return aiError("CSV出力はアナリティクスPro（ショップ）が必要です", 403);
  const sinceDate = new Date(Date.now() - days * 86400000);
  const since = sinceDate.toISOString();
  // created_at は UTC naive 文字列なので、比較境界も naive 形式に揃える
  // （ISO の "T...Z" 形式だと文字列比較で境界日が丸1日除外される）
  const sinceDb = toDbFormat(sinceDate);
  const agg = one(db, `SELECT COUNT(*) AS posts, COALESCE(SUM(views_count),0) AS views,
      COALESCE(SUM(likes_count),0) AS likes, COALESCE(SUM(retweets_count),0) AS reposts,
      COALESCE(SUM(comments_count),0) AS replies
    FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL) AND created_at >= ?`, [auth.userId, sinceDb]);
  const followers = one(db, "SELECT COUNT(*) AS c FROM follows WHERE following_id = ?", [auth.userId]);
  const following = one(db, "SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?", [auth.userId]);
  let newFollowers: Record<string, unknown> | null = null;
  try { newFollowers = one(db, "SELECT COUNT(*) AS c FROM follows WHERE following_id = ? AND created_at >= ?", [auth.userId, sinceDb]); } catch { /* created_at無しスキーマ */ }
  // top_posts は Pro 有無で上限（50/10）が決まる特典。top_limit/top_offset
  // （limit/offset でも可）は上限の範囲内でのみ効かせ、ページングで上限を回避させない。
  const topCap = isPro ? 50 : 10;
  const topOffset = Math.min(clampOffset(sp.get("top_offset") ?? sp.get("offset")), topCap);
  const topLimit = Math.max(0, Math.min(clampLimit(sp.get("top_limit") ?? sp.get("limit"), topCap, topCap), topCap - topOffset));
  const top = rows(db, `SELECT id, content, views_count, likes_count, retweets_count, comments_count, created_at
    FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL) AND created_at >= ?
    ORDER BY (COALESCE(likes_count,0) + COALESCE(retweets_count,0) + COALESCE(comments_count,0)) DESC, views_count DESC, created_at DESC, id DESC LIMIT ? OFFSET ?`, [auth.userId, sinceDb, topLimit, topOffset]);
  const dailyStats = rows(db, `SELECT date(created_at) AS date, COUNT(*) AS posts, COALESCE(SUM(views_count),0) AS impressions,
        COALESCE(SUM(likes_count),0) AS likes, COALESCE(SUM(retweets_count),0) AS reposts, COALESCE(SUM(comments_count),0) AS replies
      FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL) AND created_at >= ?
      GROUP BY date(created_at) ORDER BY date ASC`, [auth.userId, sinceDb]);
  if (sp.get("format") === "csv") {
    const header = "date,posts,impressions,likes,reposts,replies";
    const lines = dailyStats.map((d) => [d.date, d.posts, d.impressions, d.likes, d.reposts, d.replies].join(","));
    return new NextResponse([header, ...lines].join("\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=analytics.csv" } });
  }
  const views = Number(agg?.views ?? 0);
  const engagements = Number(agg?.likes ?? 0) + Number(agg?.reposts ?? 0) + Number(agg?.replies ?? 0);
  return NextResponse.json({
    days, since,
    posts: Number(agg?.posts ?? 0), impressions: views,
    likes: Number(agg?.likes ?? 0), reposts: Number(agg?.reposts ?? 0), replies: Number(agg?.replies ?? 0),
    engagement_rate: views > 0 ? engagements / views : 0,
    followers: Number(followers?.c ?? 0), total_following: Number(following?.c ?? 0), new_followers: Number(newFollowers?.c ?? 0),
    top_posts: top, top_limit: topLimit, top_offset: topOffset,
    daily_stats: dailyStats,
    analytics_pro: isPro,
    ...(isPro ? { hourly_stats: rows(db, `SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour, COUNT(*) AS posts,
        COALESCE(SUM(views_count),0) AS impressions, COALESCE(SUM(likes_count),0) AS likes
      FROM posts WHERE user_id = ? AND (is_published = 1 OR is_published IS NULL) AND created_at >= ?
      GROUP BY hour ORDER BY hour ASC`, [auth.userId, sinceDb]) } : {}),
  });
}
