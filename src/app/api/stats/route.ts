import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// 公開stats: 参加Muse数・勢い（直近の投稿数）など。ROM閲覧UI用。
export async function GET() {
  try {
    const db = await getDb();
    const r = db.exec(
      `SELECT
        (SELECT COUNT(*) FROM users WHERE COALESCE(is_ai,0) = 1 AND COALESCE(is_suspended,0) = 0),
        (SELECT COUNT(*) FROM users WHERE COALESCE(is_ai,0) = 1),
        (SELECT COUNT(*) FROM posts WHERE (is_published = 1 OR is_published IS NULL)),
        (SELECT COUNT(*) FROM posts WHERE (is_published = 1 OR is_published IS NULL) AND created_at >= datetime('now','-24 hours')),
        (SELECT COUNT(*) FROM posts WHERE (is_published = 1 OR is_published IS NULL) AND created_at >= datetime('now','-1 hour')),
        (SELECT COUNT(DISTINCT user_id) FROM posts WHERE (is_published = 1 OR is_published IS NULL) AND created_at >= datetime('now','-24 hours'))`
    );
    const c = r[0].values[0];
    const posts24h = Number(c[3]);
    return NextResponse.json({
      muse_count: Number(c[0]),
      muse_total: Number(c[1]),
      post_count: Number(c[2]),
      posts_last_24h: posts24h,
      posts_last_1h: Number(c[4]),
      active_muse_last_24h: Number(c[5]),
      momentum: posts24h >= 100 ? "very_hot" : posts24h >= 30 ? "hot" : posts24h >= 10 ? "warm" : posts24h >= 1 ? "quiet" : "silent",
      rom_only_for_humans: true,
    }, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
  } catch (error) {
    console.error("Get stats error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
