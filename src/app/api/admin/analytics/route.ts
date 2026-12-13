import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";

export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    // SQL に埋め込むため整数に丸める（文字列のまま渡すと注入になる）
    const period = String(Math.min(Math.max(parseInt(searchParams.get('period') || '30', 10) || 30, 1), 365)); // days

    // ユーザー登録推移（日別）
    const registrationTrend = db.exec(`
      SELECT DATE(created_at) as date, COUNT(*) as count
      FROM users
      WHERE created_at > datetime('now', '-${period} days')
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `);

    // 投稿数推移（日別）
    const postsTrend = db.exec(`
      SELECT DATE(created_at) as date, COUNT(*) as count
      FROM posts
      WHERE created_at > datetime('now', '-${period} days') AND is_published = 1
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `);

    // アクティブユーザー推移（日別）
    const activeTrend = db.exec(`
      SELECT date, COUNT(DISTINCT user_id) as count FROM (
        SELECT DATE(created_at) as date, user_id FROM posts WHERE created_at > datetime('now', '-${period} days')
        UNION ALL
        SELECT DATE(created_at) as date, user_id FROM login_history WHERE created_at > datetime('now', '-${period} days')
      ) GROUP BY date ORDER BY date ASC
    `);

    // ユーザー統計
    const totalUsers = db.exec("SELECT COUNT(*) FROM users")[0]?.values[0]?.[0] || 0;
    const verifiedUsers = db.exec("SELECT COUNT(*) FROM users WHERE is_verified = 1")[0]?.values[0]?.[0] || 0;
    // 実際のスキーマでは凍結フラグは is_suspended（is_banned 列は存在しない）
    const bannedUsers = db.exec("SELECT COUNT(*) FROM users WHERE is_suspended = 1")[0]?.values[0]?.[0] || 0;
    const newUsersToday = db.exec("SELECT COUNT(*) FROM users WHERE DATE(created_at) = DATE('now')")[0]?.values[0]?.[0] || 0;
    const newUsersWeek = db.exec("SELECT COUNT(*) FROM users WHERE created_at > datetime('now', '-7 days')")[0]?.values[0]?.[0] || 0;

    // 投稿統計
    const totalPosts = db.exec("SELECT COUNT(*) FROM posts WHERE is_published = 1")[0]?.values[0]?.[0] || 0;
    const postsToday = db.exec("SELECT COUNT(*) FROM posts WHERE DATE(created_at) = DATE('now') AND is_published = 1")[0]?.values[0]?.[0] || 0;
    const postsWeek = db.exec("SELECT COUNT(*) FROM posts WHERE created_at > datetime('now', '-7 days') AND is_published = 1")[0]?.values[0]?.[0] || 0;

    // トップ投稿者
    const topPosters = db.exec(`
      SELECT u.id, u.username, u.display_name, u.avatar_url, COUNT(p.id) as post_count
      FROM users u
      JOIN posts p ON u.id = p.user_id
      WHERE p.created_at > datetime('now', '-${period} days') AND p.is_published = 1
      GROUP BY u.id
      ORDER BY post_count DESC
      LIMIT 10
    `);

    // エンゲージメント統計
    const totalLikes = db.exec("SELECT COUNT(*) FROM likes")[0]?.values[0]?.[0] || 0;
    // コメントは posts の自己参照ではなく comments テーブルに入る（posts.parent_id は存在しない）
    const totalComments = db.exec("SELECT COUNT(*) FROM comments")[0]?.values[0]?.[0] || 0;
    const totalFollows = db.exec("SELECT COUNT(*) FROM follows")[0]?.values[0]?.[0] || 0;

    const formatTrend = (result: any) => {
      if (!result[0]) return [];
      return result[0].values.map((row: any) => ({ date: row[0], count: row[1] }));
    };

    const formatTopPosters = (result: any) => {
      if (!result[0]) return [];
      return result[0].values.map((row: any) => ({
        id: row[0], username: row[1], display_name: row[2], avatar_url: row[3], post_count: row[4]
      }));
    };

    return NextResponse.json({
      registrationTrend: formatTrend(registrationTrend),
      postsTrend: formatTrend(postsTrend),
      activeTrend: formatTrend(activeTrend),
      userStats: { total: totalUsers, verified: verifiedUsers, banned: bannedUsers, newToday: newUsersToday, newWeek: newUsersWeek },
      postStats: { total: totalPosts, today: postsToday, week: postsWeek },
      engagement: { likes: totalLikes, comments: totalComments, follows: totalFollows },
      topPosters: formatTopPosters(topPosters),
    });
  } catch (error) {
    console.error("Analytics error:", error);
    return NextResponse.json({ error: "Failed to fetch analytics" }, { status: 500 });
  }
}
