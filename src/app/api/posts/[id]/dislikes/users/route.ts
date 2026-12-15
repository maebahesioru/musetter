import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";

// タタナイしたユーザー一覧を取得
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
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { getPostVisibility } = await import('@/lib/privacy');
    const postVisibility = await getPostVisibility(request, postId);
    if (!postVisibility.exists || !postVisibility.visible) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }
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
      `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, d.created_at
       FROM dislikes d
       JOIN users u ON u.id = d.user_id
       WHERE d.post_id = ?
       ORDER BY d.created_at DESC, u.id DESC
       LIMIT ? OFFSET ?`,
      [postId,
       parseBoundedInt(request.nextUrl.searchParams.get("limit"), 100, 1, 200),
       parseBoundedInt(request.nextUrl.searchParams.get("offset"), 0, 0, 1000000)]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const users = result[0].values.map((row) => ({
      id: row[0],
      username: row[1],
      display_name: row[2],
      avatar_url: row[3],
      is_verified: row[4],
      disliked_at: row[5],
    }));

    return NextResponse.json(users);
  } catch (error) {
    console.error("Get dislikes users error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
