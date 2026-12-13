import { NextResponse, NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { publishDueScheduledPosts } from "@/lib/models/post";

// 予約投稿を公開するエンドポイント（cronジョブから呼び出し）
export async function POST(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const publishedIds = await publishDueScheduledPosts();
    if (publishedIds.length === 0) {
      return NextResponse.json({ message: "No posts to publish", count: 0 });
    }

    return NextResponse.json({
      message: `Published ${publishedIds.length} scheduled posts`,
      count: publishedIds.length,
    });
  } catch (error) {
    console.error("Publish scheduled posts error:", error);
    return NextResponse.json(
      { error: "Failed to publish scheduled posts" },
      { status: 500 }
    );
  }
}

// 予約投稿の状態を確認（デバッグ用）
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const db = await getDb();
    const now = new Date().toISOString();

    const pendingResult = db.exec(
      `SELECT COUNT(*) FROM posts WHERE is_published = 0 AND scheduled_at IS NOT NULL`
    );
    const pendingCount = pendingResult[0]?.values[0]?.[0] as number || 0;

    const dueResult = db.exec(
      `SELECT COUNT(*) FROM posts WHERE is_published = 0 AND scheduled_at IS NOT NULL AND datetime(scheduled_at) <= datetime('now')`
    );
    const dueCount = dueResult[0]?.values[0]?.[0] as number || 0;

    return NextResponse.json({
      pendingScheduledPosts: pendingCount,
      dueForPublishing: dueCount,
      currentTime: now,
    });
  } catch (error) {
    console.error("Get scheduled posts status error:", error);
    return NextResponse.json(
      { error: "Failed to get scheduled posts status" },
      { status: 500 }
    );
  }
}
