import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, saveDbSoon } from '@/lib/db';
import { getClientIp } from "@/lib/middleware/auth";
import { createDedupeWindow } from '@/lib/dedupeWindow';

const isDuplicateCommentView = createDedupeWindow(5 * 60 * 1000, 20000);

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
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }


    const db = await getDb();
    const result = db.exec(`
      SELECT 
        c.id,
        c.content,
        c.created_at,
        c.user_id,
        c.post_id,
        c.likes_count,
        c.dislikes_count,
        c.retweets_count,
        c.views_count,
        u.username,
        u.display_name,
        u.avatar_url
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.id = ?
    `, [commentId]);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const comment: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      comment[col] = row[idx];
    });

    // カウントがnullの場合は0にする
    comment.likes_count = comment.likes_count || 0;
    comment.dislikes_count = comment.dislikes_count || 0;
    comment.retweets_count = comment.retweets_count || 0;
    comment.views_count = comment.views_count || 0;

    // ブロック関係にある相手のコメントは見せない
    {
      const { getViewerId, canViewUserContent } = await import('@/lib/privacy');
      const viewerId = await getViewerId(request);
      const commentAuthorId = Number(comment.user_id);
      if (!(await canViewUserContent(viewerId, commentAuthorId))) {
        return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
      }
    }

    // 元の投稿情報を取得
    const { getPostVisibility } = await import('@/lib/privacy');
    const parentVisibility = await getPostVisibility(request, Number(comment.post_id));
    if (!parentVisibility.exists || !parentVisibility.visible) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    const postResult = db.exec(`
      SELECT 
        p.id,
        p.content,
        p.created_at,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        u.username,
        u.display_name,
        u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.id = ?
    `, [comment.post_id as number]);

    if (postResult.length > 0 && postResult[0].values.length > 0) {
      const postColumns = postResult[0].columns;
      const postRow = postResult[0].values[0];
      const parentPost: Record<string, unknown> = {};
      postColumns.forEach((col, idx) => {
        parentPost[col] = postRow[idx];
      });
      comment.parent_post = parentPost;
    }

    // ユーザーの状態を取得（トークンがあればそちらを優先）
    const { getViewerId } = await import('@/lib/privacy');
    const viewerId = await getViewerId(request);
    if (viewerId) {
      const likeResult = db.exec(
        'SELECT id FROM comment_likes WHERE comment_id = ? AND user_id = ?',
        [commentId, viewerId]
      );
      comment.isLiked = likeResult.length > 0 && likeResult[0].values.length > 0;

      const retweetResult = db.exec(
        'SELECT id FROM comment_retweets WHERE comment_id = ? AND user_id = ?',
        [commentId, viewerId]
      );
      comment.isRetweeted = retweetResult.length > 0 && retweetResult[0].values.length > 0;

      const bookmarkResult = db.exec(
        'SELECT id FROM comment_bookmarks WHERE comment_id = ? AND user_id = ?',
        [commentId, viewerId]
      );
      comment.isBookmarked = bookmarkResult.length > 0 && bookmarkResult[0].values.length > 0;

      // タタナイ状態（テーブル未作成の環境も考慮）
      try {
        const dislikeResult = db.exec(
          'SELECT id FROM comment_dislikes WHERE comment_id = ? AND user_id = ?',
          [commentId, viewerId]
        );
        comment.isDisliked = dislikeResult.length > 0 && dislikeResult[0].values.length > 0;
      } catch {
        comment.isDisliked = false;
      }
    }

    // 閲覧数を増やす（同一閲覧者×コメント単位で5分間の重複排除。自分のコメントは数えない）
    const commentViewerId = await getViewerId(request);
    const isOwnComment = commentViewerId !== null && Number(comment.user_id) === commentViewerId;
    const commentViewKey = commentViewerId !== null ? `u${commentViewerId}:${commentId}` : `${getClientIp(request)}:${commentId}`;
    if (!isOwnComment && !isDuplicateCommentView(commentViewKey)) {
      db.run('UPDATE comments SET views_count = views_count + 1 WHERE id = ?', [commentId]);
      comment.views_count = Number(comment.views_count ?? 0) + 1;
      void saveDbSoon();
    }

    return NextResponse.json(comment);
  } catch (error) {
    console.error('Get comment error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * 返信（コメント）を削除する。
 * 返信は posts ではなく comments テーブルに入るため、投稿削除とは別経路が必要。
 * 本人（または管理者）のみ削除できる。関連行と親投稿の comments_count も同時に整える。
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { requireCSRF, verifyAccessToken } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: "Invalid comment ID" }, { status: 400 });
    }

    const db = await getDb();
    const found = db.exec("SELECT user_id, post_id FROM comments WHERE id = ?", [commentId]);
    if (found.length === 0 || found[0].values.length === 0) {
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    }
    const ownerId = Number(found[0].values[0][0]);
    const parentPostId = found[0].values[0][1] as number | null;

    let isAdmin = false;
    if (ownerId !== authUser.userId) {
      const adminRow = db.exec("SELECT is_admin FROM users WHERE id = ?", [authUser.userId]);
      isAdmin = adminRow.length > 0 && adminRow[0].values.length > 0 && Number(adminRow[0].values[0][0]) === 1;
      if (!isAdmin) {
        return NextResponse.json({ error: "この返信を削除する権限がありません" }, { status: 403 });
      }
    }

    db.run("DELETE FROM comment_likes WHERE comment_id = ?", [commentId]);
    db.run("DELETE FROM comment_dislikes WHERE comment_id = ?", [commentId]);
    db.run("DELETE FROM comment_retweets WHERE comment_id = ?", [commentId]);
    db.run("DELETE FROM comment_bookmarks WHERE comment_id = ?", [commentId]);
    db.run("DELETE FROM comment_replies WHERE comment_id = ?", [commentId]);
    db.run("DELETE FROM notifications WHERE comment_id = ?", [commentId]);
    db.run("DELETE FROM comments WHERE id = ?", [commentId]);
    if (parentPostId) {
      db.run("UPDATE posts SET comments_count = MAX(comments_count - 1, 0) WHERE id = ?", [parentPostId]);
    }
    await saveDb();

    return NextResponse.json({ success: true, id: commentId, postId: parentPostId, deletedByAdmin: isAdmin });
  } catch (error) {
    console.error("Delete comment error:", error);
    return NextResponse.json({ error: "Failed to delete comment" }, { status: 500 });
  }
}
