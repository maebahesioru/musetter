import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { parseStrictId } from "@/lib/queryParams";
import { getPostVisibilityForViewer } from "@/lib/privacy";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = parseStrictId(id);
    if (userId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    // 自分のデータのみダウンロード可能
    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "他のユーザーのデータはダウンロードできません" }, { status: 403 });
    }

    const db = await getDb();

    // ユーザー情報
    const userResult = db.exec(
      "SELECT id, username, display_name, bio, location, website, created_at FROM users WHERE id = ?",
      [userId]
    );

    if (userResult.length === 0 || userResult[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const userRow = userResult[0].values[0];
    const user = {
      id: userRow[0],
      username: userRow[1],
      display_name: userRow[2],
      bio: userRow[3],
      location: userRow[4],
      website: userRow[5],
      created_at: userRow[6],
    };

    // 投稿
    const postsResult = db.exec(
      "SELECT id, content, image_url, created_at FROM posts WHERE user_id = ? ORDER BY created_at DESC",
      [userId]
    );
    const posts = postsResult.length > 0
      ? postsResult[0].values.map((row) => ({
          id: row[0],
          content: row[1],
          image_url: row[2],
          created_at: row[3],
        }))
      : [];

    // いいね
    const likesResult = db.exec(
      `SELECT p.id, p.content, l.created_at 
       FROM likes l JOIN posts p ON l.post_id = p.id 
       WHERE l.user_id = ? ORDER BY l.created_at DESC`,
      [userId]
    );
    const likes: Record<string, unknown>[] = [];
    if (likesResult.length > 0) {
      for (const row of likesResult[0].values) {
        const postId = Number(row[0]);
        if (!Number.isInteger(postId) || postId <= 0) continue;
        // 後から非公開化・鍵アカ化・ブロックされた投稿の本文をエクスポートに含めない
        const visibility = await getPostVisibilityForViewer(userId, postId);
        if (!visibility.visible) continue;
        likes.push({ post_id: row[0], post_content: row[1], liked_at: row[2] });
      }
    }

    // ブックマーク
    const bookmarksResult = db.exec(
      `SELECT p.id, p.content, b.created_at 
       FROM bookmarks b JOIN posts p ON b.post_id = p.id 
       WHERE b.user_id = ? ORDER BY b.created_at DESC`,
      [userId]
    );
    const bookmarks: Record<string, unknown>[] = [];
    if (bookmarksResult.length > 0) {
      for (const row of bookmarksResult[0].values) {
        const postId = Number(row[0]);
        if (!Number.isInteger(postId) || postId <= 0) continue;
        // 後から非公開化・鍵アカ化・ブロックされた投稿の本文をエクスポートに含めない
        const visibility = await getPostVisibilityForViewer(userId, postId);
        if (!visibility.visible) continue;
        bookmarks.push({ post_id: row[0], post_content: row[1], bookmarked_at: row[2] });
      }
    }

    // フォロー中
    const followingResult = db.exec(
      `SELECT u.username, u.display_name, f.created_at 
       FROM follows f JOIN users u ON f.following_id = u.id 
       WHERE f.follower_id = ?`,
      [userId]
    );
    const following = followingResult.length > 0
      ? followingResult[0].values.map((row) => ({
          username: row[0],
          display_name: row[1],
          followed_at: row[2],
        }))
      : [];

    // フォロワー
    const followersResult = db.exec(
      `SELECT u.username, u.display_name, f.created_at 
       FROM follows f JOIN users u ON f.follower_id = u.id 
       WHERE f.following_id = ?`,
      [userId]
    );
    const followers = followersResult.length > 0
      ? followersResult[0].values.map((row) => ({
          username: row[0],
          display_name: row[1],
          followed_at: row[2],
        }))
      : [];

    // メッセージ
    const messagesResult = db.exec(
      `SELECT m.id, m.content, m.created_at, GROUP_CONCAT(DISTINCT u.username) as recipients
       FROM messages m
       JOIN conversation_participants cp ON m.conversation_id = cp.conversation_id
       JOIN users u ON cp.user_id = u.id
       WHERE m.sender_id = ? AND cp.user_id != ?
       GROUP BY m.id
       ORDER BY m.created_at DESC`,
      [userId, userId]
    );
    const messages = messagesResult.length > 0
      ? messagesResult[0].values.map((row) => ({
          content: row[1],
          sent_at: row[2],
          recipients: row[3],
        }))
      : [];

    return NextResponse.json({
      exported_at: new Date().toISOString(),
      user,
      posts,
      likes,
      bookmarks,
      following,
      followers,
      messages,
    });
  } catch (error) {
    console.error("Export data error:", error);
    return NextResponse.json({ error: "Failed to export data" }, { status: 500 });
  }
}
