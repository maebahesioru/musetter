import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getQuotedPostsByIds } from "@/lib/models/post";
import { parseBoundedInt } from "@/lib/queryParams";

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  // parseInt("1.5") は 1 に切り捨てられるため、数字のみを厳格に受け付ける
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const { getPostVisibility, getViewerId, getBlockRelatedUserIds } = await import('@/lib/privacy');
    const postVisibility = await getPostVisibility(request, postId);
    if (!postVisibility.exists || !postVisibility.visible) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    // いいね等の状態はクエリ userId ではなくトークン由来の閲覧者で判定する
    const userIdNum = (await getViewerId(request)) ?? undefined;
    const viewerForFilter = userIdNum ?? -1;
    const blockedUserIds = userIdNum ? await getBlockRelatedUserIds(userIdNum) : [];
    const blockFilter = blockedUserIds.length > 0
      ? `AND p.user_id NOT IN (${blockedUserIds.map(() => '?').join(',')})`
      : '';
    const sort = searchParams.get("sort") || "relevant";
    const quoteLimit = parseBoundedInt(searchParams.get("limit"), 100, 1, 100);
    const quoteOffset = parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000);

    const db = await getDb();

    // ソート順を決定
    const orderBy = sort === "latest" 
      ? "p.created_at DESC" 
      : "(p.likes_count + p.retweets_count + p.comments_count) DESC, p.created_at DESC";

    // この投稿を引用している投稿を取得
    const result = db.exec(
      `
      SELECT 
        p.id,
        p.content,
        p.image_url,
        p.image_alt,
        p.quote_post_id,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        p.created_at,
        p.user_id,
        u.username,
        u.display_name,
        u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.quote_post_id = ?
        AND (p.is_published = 1 OR p.is_published IS NULL)
        AND (
          u.is_private = 0 OR u.is_private IS NULL OR u.id = ?
          OR EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = ? AND f.following_id = u.id
          )
        )
        ${blockFilter}
      ORDER BY ${orderBy}, p.id DESC
      LIMIT ? OFFSET ?
    `,
      [postId, viewerForFilter, viewerForFilter, ...blockedUserIds, quoteLimit, quoteOffset]
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    let posts = result[0].values.map((row: unknown[]) => {
      const post: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        post[col] = row[idx];
      });
      return post;
    });

    if (posts.length === 0) {
      return NextResponse.json([]);
    }
    // 内部フィルタ用の user_id は従来のレスポンス形状に合わせて落とす
    for (const post of posts) {
      delete post.user_id;
    }

    // 引用投稿のデータを取得
    const quotePostIds = posts
      .filter((p) => p.quote_post_id)
      .map((p) => p.quote_post_id as number);

    if (quotePostIds.length > 0) {
      const quotedPostsMap = await getQuotedPostsByIds(quotePostIds);
      posts.forEach((post) => {
        if (post.quote_post_id) {
          post.quoted_post = quotedPostsMap.get(post.quote_post_id as number) || null;
        }
      });

      const { stripInvisibleQuotedPosts } = await import('@/lib/privacy');
      // 引用元の可視性はクエリの userId ではなくトークンの閲覧者で判定する
      await stripInvisibleQuotedPosts(await getViewerId(request), posts);
    }

    // ユーザーIDがある場合、いいね・ブックマーク状態を取得
    if (userIdNum) {
      const postIds = posts.map((p) => p.id as number);
      const placeholders = postIds.map(() => "?").join(",");

      // いいね状態を取得
      const likesResult = db.exec(
        `SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const likedPostIds = new Set(
        likesResult.length > 0 ? likesResult[0].values.map((v) => v[0]) : []
      );

      // ブックマーク状態を取得
      const bookmarksResult = db.exec(
        `SELECT post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const bookmarkedPostIds = new Set(
        bookmarksResult.length > 0 ? bookmarksResult[0].values.map((v) => v[0]) : []
      );

      // リツイート状態を取得
      const retweetsResult = db.exec(
        `SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const retweetedPostIds = new Set(
        retweetsResult.length > 0 ? retweetsResult[0].values.map((v) => v[0]) : []
      );

      posts.forEach((post) => {
        post.isLiked = likedPostIds.has(post.id as number);
        post.isBookmarked = bookmarkedPostIds.has(post.id as number);
        post.isRetweeted = retweetedPostIds.has(post.id as number);
      });
    }

    return NextResponse.json(posts);
  } catch (error) {
    console.error("Get quotes error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
