import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { parseBoundedInt } from "@/lib/queryParams";

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  // parseInt("1.5") は 1 に切り捨てられるため、数字のみを厳格に受け付ける
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

// リツイートしたユーザー一覧を取得（投稿者のみ）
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
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const { getPostVisibility } = await import('@/lib/privacy');
    const postVisibility = await getPostVisibility(request, postId);
    if (!postVisibility.exists || !postVisibility.visible) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const db = await getDb();

    const postResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    const postOwnerId = Number(postResult[0].values[0][0]);
    if (postOwnerId !== authUser.userId) {
      return NextResponse.json({ error: "権限がありません" }, { status: 403 });
    }

    // sort=latest は新着順、既定(relevant)はフォロー中のユーザーを優先する
    const sort = request.nextUrl.searchParams.get("sort") === "latest" ? "latest" : "relevant";
    const orderClause =
      sort === "latest"
        ? "ORDER BY r.created_at DESC"
        : "ORDER BY CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) THEN 0 ELSE 1 END, r.created_at DESC";
    const queryParams: (number | string)[] = [postId, authUser.userId, authUser.userId];
    if (sort !== "latest") queryParams.push(authUser.userId);
    queryParams.push(
      parseBoundedInt(request.nextUrl.searchParams.get("limit"), 100, 1, 200),
      parseBoundedInt(request.nextUrl.searchParams.get("offset"), 0, 0, 1000000));

    const result = db.exec(
      "SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio" +
        " FROM retweets r" +
        " JOIN users u ON r.user_id = u.id" +
        " WHERE r.post_id = ?" +
        " AND NOT EXISTS (" +
        "   SELECT 1 FROM user_blocks b" +
        "   WHERE (b.user_id = ? AND b.blocked_user_id = u.id)" +
        "      OR (b.user_id = u.id AND b.blocked_user_id = ?)" +
        " )" +
        " " + orderClause + ", u.id DESC LIMIT ? OFFSET ?",
      queryParams
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const users = result[0].values.map((row: unknown[]) => {
      const user: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        user[col] = row[idx];
      });
      return user;
    });

    return NextResponse.json(users);
  } catch (error) {
    console.error("Get retweet users error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
