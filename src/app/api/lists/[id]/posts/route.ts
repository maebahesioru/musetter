import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { getViewerId, getBlockRelatedUserIds, canViewUserContent } from "@/lib/privacy";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const listId = parseStrictId(id);
    if (listId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { searchParams } = new URL(request.url);

    const db = await getDb();

    // リストの存在確認＋公開設定の検証（非公開リストの投稿は所有者のみ）
    const listExists = db.exec("SELECT user_id, is_private FROM lists WHERE id = ? LIMIT 1", [listId]);
    if (listExists.length === 0 || listExists[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }
    const listOwnerId = Number(listExists[0].values[0][0]);
    const isPrivate = Number(listExists[0].values[0][1]);
    if (isPrivate) {
      const authUser = await verifyAccessToken(request);
      if (!authUser || authUser.userId !== listOwnerId) {
        return NextResponse.json({ error: "This list is private" }, { status: 403 });
      }
    }
    // 所有者のコンテンツが見えない場合（ブロック/停止/鍵アカ非フォロワー）はリスト自体を伏せる。自分のリストは例外
    const viewerId = await getViewerId(request);
    if (viewerId !== listOwnerId && !(await canViewUserContent(viewerId, listOwnerId))) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    // リストメンバーのIDを取得
    const membersResult = db.exec(
      "SELECT user_id FROM list_members WHERE list_id = ?",
      [listId]
    );

    if (membersResult.length === 0 || membersResult[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const memberIds = membersResult[0].values.map((v) => v[0] as number);
    const placeholders = memberIds.map(() => "?").join(",");

    // 可視性とブロック関係を LIMIT 前に除外する。LIMIT 後に filter すると、
    // 非表示の投稿が枠を消費して古い公開投稿が返らなくなる。
    const conditions: string[] = [
      `p.user_id IN (${placeholders})`,
      "(p.is_published = 1 OR p.is_published IS NULL)",
      `(u.is_private = 0 OR u.is_private IS NULL OR u.id = ?
        OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))`,
    ];
    const queryParams: (string | number)[] = [...memberIds, viewerId ?? 0, viewerId ?? 0];

    if (viewerId) {
      const blockedUserIds = await getBlockRelatedUserIds(viewerId);
      if (blockedUserIds.length > 0) {
        conditions.push(`u.id NOT IN (${blockedUserIds.map(() => "?").join(",")})`);
        queryParams.push(...blockedUserIds);
      }
    }

    // メンバーの投稿を取得
    const postsResult = db.exec(`
      SELECT 
        p.id, p.user_id, p.content, p.image_url, p.image_alt, p.created_at,
        p.likes_count, p.comments_count, p.views_count, p.retweets_count,
        u.username, u.display_name, u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE ${conditions.join(" AND ")}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ? OFFSET ?
    `, [...queryParams,
        parseBoundedInt(searchParams.get("limit"), 50, 1, 100),
        parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000)]);

    if (postsResult.length === 0) {
      return NextResponse.json([]);
    }

    const posts = postsResult[0].values.map((row) => ({
      id: row[0],
      user_id: row[1],
      content: row[2],
      image_url: row[3],
      image_alt: row[4],
      created_at: row[5],
      likes_count: row[6],
      comments_count: row[7],
      views_count: row[8],
      retweets_count: row[9],
      username: row[10],
      display_name: row[11],
      avatar_url: row[12],
    }));

    // ユーザーの状態を取得
    if (viewerId && posts.length > 0) {
      const userIdNum = viewerId;
      const postIds = posts.map((p) => p.id);
      const postPlaceholders = postIds.map(() => "?").join(",");

      // いいね状態
      const likesResult = db.exec(
        `SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${postPlaceholders})`,
        [userIdNum, ...postIds]
      );
      const likedIds = new Set(
        likesResult.length > 0 ? likesResult[0].values.map((v) => v[0]) : []
      );

      // ブックマーク状態
      const bookmarksResult = db.exec(
        `SELECT post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${postPlaceholders})`,
        [userIdNum, ...postIds]
      );
      const bookmarkedIds = new Set(
        bookmarksResult.length > 0 ? bookmarksResult[0].values.map((v) => v[0]) : []
      );

      // リツイート状態
      const retweetsResult = db.exec(
        `SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${postPlaceholders})`,
        [userIdNum, ...postIds]
      );
      const retweetedIds = new Set(
        retweetsResult.length > 0 ? retweetsResult[0].values.map((v) => v[0]) : []
      );

      posts.forEach((post: any) => {
        post.isLiked = likedIds.has(post.id);
        post.isBookmarked = bookmarkedIds.has(post.id);
        post.isRetweeted = retweetedIds.has(post.id);
      });
    }

    return NextResponse.json(posts);
  } catch (error) {
    console.error("Get list posts error:", error);
    return NextResponse.json({ error: "Failed to get posts" }, { status: 500 });
  }
}
