import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { toDbFormat } from "@/lib/utils/date";
import { parseBoundedInt } from "@/lib/queryParams";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const period = searchParams.get("period") || "28d";
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    const userIdNum = parseInt(userId);

    // 期間を計算
    const days = period === "7d" ? 7 : period === "90d" ? 90 : 28;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    // posts.created_at は UTC naive なので、比較用の境界も naive に揃える
    const startDateStr = toDbFormat(startDate);

    // 投稿数
    const postsResult = db.exec(
      `SELECT COUNT(*) FROM posts WHERE user_id = ? AND created_at >= ?`,
      [userIdNum, startDateStr]
    );
    const totalPosts = postsResult[0]?.values[0]?.[0] as number || 0;

    // インプレッション（views_count の合計）
    const impressionsResult = db.exec(
      `SELECT COALESCE(SUM(views_count), 0) FROM posts WHERE user_id = ? AND created_at >= ?`,
      [userIdNum, startDateStr]
    );
    const totalImpressions = impressionsResult[0]?.values[0]?.[0] as number || 0;

    // いいね数
    const likesResult = db.exec(
      `SELECT COALESCE(SUM(likes_count), 0) FROM posts WHERE user_id = ? AND created_at >= ?`,
      [userIdNum, startDateStr]
    );
    const totalLikes = likesResult[0]?.values[0]?.[0] as number || 0;

    // リポスト数
    const retweetsResult = db.exec(
      `SELECT COALESCE(SUM(retweets_count), 0) FROM posts WHERE user_id = ? AND created_at >= ?`,
      [userIdNum, startDateStr]
    );
    const totalRetweets = retweetsResult[0]?.values[0]?.[0] as number || 0;

    // 返信数
    const repliesResult = db.exec(
      `SELECT COALESCE(SUM(comments_count), 0) FROM posts WHERE user_id = ? AND created_at >= ?`,
      [userIdNum, startDateStr]
    );
    const totalReplies = repliesResult[0]?.values[0]?.[0] as number || 0;

    // フォロワー数
    const followersResult = db.exec(
      `SELECT COUNT(*) FROM follows WHERE following_id = ?`,
      [userIdNum]
    );
    const totalFollowers = followersResult[0]?.values[0]?.[0] as number || 0;

    // フォロー数
    const followingResult = db.exec(
      `SELECT COUNT(*) FROM follows WHERE follower_id = ?`,
      [userIdNum]
    );
    const totalFollowing = followingResult[0]?.values[0]?.[0] as number || 0;

    // エンゲージメント率
    const totalEngagements = totalLikes + totalRetweets + totalReplies;
    const engagementRate = totalImpressions > 0
      ? ((totalEngagements / totalImpressions) * 100).toFixed(2) + "%"
      : "0%";

    // トップポスト（エンゲージメント順）
    const topPostsResult = db.exec(
      `SELECT id, content, views_count, likes_count, retweets_count, comments_count
       FROM posts 
       WHERE user_id = ? AND created_at >= ?
       ORDER BY (likes_count + retweets_count + comments_count) DESC, id DESC
       LIMIT ? OFFSET ?`,
      [userIdNum, startDateStr,
       parseBoundedInt(searchParams.get("top_limit") ?? searchParams.get("limit"), 5, 1, 50),
       parseBoundedInt(searchParams.get("top_offset") ?? searchParams.get("offset"), 0, 0, 1000000)]
    );

    const topPosts = topPostsResult.length > 0
      ? topPostsResult[0].values.map((row) => ({
          id: row[0] as number,
          content: row[1] as string,
          impressions: row[2] as number,
          likes: row[3] as number,
          retweets: row[4] as number,
          replies: row[5] as number,
        }))
      : [];

    // 日別統計
    const dailyStatsResult = db.exec(
      `SELECT DATE(created_at) as date, 
              SUM(views_count) as impressions,
              SUM(likes_count + retweets_count + comments_count) as engagements
       FROM posts 
       WHERE user_id = ? AND created_at >= ?
       GROUP BY DATE(created_at)
       ORDER BY date DESC
       LIMIT ? OFFSET ?`,
      [userIdNum, startDateStr,
       parseBoundedInt(searchParams.get("daily_limit"), 30, 1, 366),
       parseBoundedInt(searchParams.get("daily_offset"), 0, 0, 1000000)]
    );

    const dailyStats = dailyStatsResult.length > 0
      ? dailyStatsResult[0].values.map((row) => ({
          date: row[0] as string,
          impressions: row[1] as number || 0,
          engagements: row[2] as number || 0,
        }))
      : [];

    return NextResponse.json({
      totalPosts,
      totalImpressions,
      totalLikes,
      totalRetweets,
      totalReplies,
      totalFollowers,
      totalFollowing,
      engagementRate,
      topPosts,
      dailyStats,
    });
  } catch (error) {
    console.error("Analytics error:", error);
    return NextResponse.json({ error: "Failed to get analytics" }, { status: 500 });
  }
}
