import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { parseStrictId } from "@/lib/queryParams";

// ポストのアナリティクスを取得（投稿者本人のみ）
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = parseStrictId(id);
    if (postId === null) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const db = await getDb();

    const postResult = db.exec(
      `SELECT
        p.id,
        p.user_id,
        p.content,
        p.views_count,
        p.likes_count,
        p.comments_count,
        p.retweets_count,
        (SELECT COUNT(*) FROM bookmarks b WHERE b.post_id = p.id) as bookmarks_count,
        p.created_at,
        u.username,
        u.display_name
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.id = ?`,
      [postId]
    );

    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const columns = postResult[0].columns;
    const row = postResult[0].values[0];
    const post: Record<string, unknown> = {};
    columns.forEach((col, i) => {
      post[col] = row[i];
    });

    if (Number(post.user_id) !== Number(authUser.userId)) {
      return NextResponse.json({ error: "権限がありません" }, { status: 403 });
    }

    const views = (post.views_count as number) || 0;
    const engagements =
      ((post.likes_count as number) || 0) +
      ((post.comments_count as number) || 0) +
      ((post.retweets_count as number) || 0) +
      ((post.bookmarks_count as number) || 0);
    const engagementRate = views > 0 ? ((engagements / views) * 100).toFixed(2) : "0.00";

    return NextResponse.json({
      post,
      analytics: {
        impressions: post.views_count,
        engagements,
        engagementRate: `${engagementRate}%`,
        likes: post.likes_count,
        replies: post.comments_count,
        reposts: post.retweets_count,
        bookmarks: post.bookmarks_count,
      },
    });
  } catch (error) {
    console.error("Analytics error:", error);
    return NextResponse.json({ error: "Failed to get analytics" }, { status: 500 });
  }
}
