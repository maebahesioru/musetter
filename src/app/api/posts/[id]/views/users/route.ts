import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDbSoon } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";

// 投稿閲覧を記録
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ success: false });
    }

    const { id } = await params;
    const postId = parseStrictId(id);
    if (postId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { getPostVisibility } = await import('@/lib/privacy');
    const postVisibility = await getPostVisibility(request, postId);
    if (!postVisibility.exists || !postVisibility.visible) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }
    if (postId === null) {
      return NextResponse.json({ success: false });
    }

    const db = await getDb();

    // 投稿の所有者は記録しない
    const postResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return NextResponse.json({ success: false });
    }
    const postOwnerId = postResult[0].values[0][0] as number;
    if (postOwnerId === authUser.userId) {
      return NextResponse.json({ success: true });
    }

    // 同じユーザーからの閲覧は1時間に1回まで記録
    const recentView = db.exec(
      `SELECT id FROM post_views 
       WHERE post_id = ? AND viewer_user_id = ? 
       AND viewed_at > datetime('now', '-1 hour')`,
      [postId, authUser.userId]
    );

    if (recentView.length > 0 && recentView[0].values.length > 0) {
      return NextResponse.json({ success: true });
    }

    db.run(
      "INSERT INTO post_views (post_id, viewer_user_id) VALUES (?, ?)",
      [postId, authUser.userId]
    );

    void saveDbSoon();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Record post view error:", error);
    return NextResponse.json({ success: false });
  }
}

// 投稿閲覧者一覧を取得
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

    // 投稿の所有者か確認
    const postResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    const postOwnerId = postResult[0].values[0][0] as number;
    if (postOwnerId !== authUser.userId) {
      return NextResponse.json({ error: "権限がありません" }, { status: 403 });
    }

    const result = db.exec(
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified,
              MAX(pv.viewed_at) as last_viewed_at,
              COUNT(*) as view_count
       FROM post_views pv
       JOIN users u ON u.id = pv.viewer_user_id
       WHERE pv.post_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.user_id = ? AND b.blocked_user_id = u.id)
              OR (b.user_id = u.id AND b.blocked_user_id = ?)
         )
       GROUP BY pv.viewer_user_id
       ORDER BY last_viewed_at DESC, pv.viewer_user_id DESC
       LIMIT ? OFFSET ?`,
      [postId, authUser.userId, authUser.userId,
       parseBoundedInt(request.nextUrl.searchParams.get("limit"), 100, 1, 200),
       parseBoundedInt(request.nextUrl.searchParams.get("offset"), 0, 0, 1000000)]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const viewers = result[0].values.map((row) => ({
      id: row[0],
      username: row[1],
      display_name: row[2],
      avatar_url: row[3],
      is_verified: row[4],
      last_viewed_at: row[5],
      view_count: row[6],
    }));

    return NextResponse.json(viewers);
  } catch (error) {
    console.error("Get post viewers error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
