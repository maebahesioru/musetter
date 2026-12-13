import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { verifyAccessToken } from "@/lib/middleware/auth";
import { parseDbDate } from "@/lib/utils/date";
import { getPostVisibilityForViewer, getBlockRelatedUserIds } from '@/lib/privacy';

export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    // 認証済みユーザーと一致するか確認
    if (!userId || parseInt(userId) !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const userIdNum = parseInt(userId);

    // ページング・フォルダ絞り込み
    const pageNum = Math.min(Math.max(1, parseInt(searchParams.get('page') || '1') || 1), 100000);
    const limitNum = Math.min(Math.max(parseInt(searchParams.get('limit') || '20') || 20, 1), 100);
    const folderIdRaw = searchParams.get('folderId');
    const parsedFolderId = folderIdRaw ? parseInt(folderIdRaw) : NaN;
    const folderFilter = Number.isInteger(parsedFolderId) && parsedFolderId > 0 ? parsedFolderId : null;

    const db = await getDb();
    
    // 投稿のブックマークを取得
    const postsResult = db.exec(`
      SELECT 
        p.id,
        p.content,
        p.image_url,
        p.image_alt,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        p.created_at,
        u.id as user_id,
        u.username,
        u.display_name,
        u.avatar_url,
        b.created_at as bookmarked_at,
        b.folder_id as folder_id,
        'post' as type
      FROM bookmarks b
      JOIN posts p ON b.post_id = p.id
      JOIN users u ON p.user_id = u.id
      WHERE b.user_id = ?${folderFilter !== null ? ' AND b.folder_id = ?' : ''}
    `, folderFilter !== null ? [userIdNum, folderFilter] : [userIdNum]);

    // コメントのブックマークを取得
    const commentsResult = db.exec(`
      SELECT 
        c.id,
        c.content,
        NULL as image_url,
        NULL as image_alt,
        c.likes_count,
        0 as comments_count,
        c.views_count,
        c.retweets_count,
        c.created_at,
        u.id as user_id,
        u.username,
        u.display_name,
        u.avatar_url,
        cb.created_at as bookmarked_at,
        NULL as folder_id,
        'comment' as type,
        c.post_id as parent_post_id
      FROM comment_bookmarks cb
      JOIN comments c ON cb.comment_id = c.id
      JOIN users u ON c.user_id = u.id
      WHERE cb.user_id = ?
    `, [userIdNum]);

    const items: any[] = [];

    // 投稿を追加
    if (postsResult.length > 0) {
      const columns = postsResult[0].columns;
      postsResult[0].values.forEach(row => {
        const post: any = {};
        columns.forEach((col, idx) => {
          post[col] = row[idx];
        });
        items.push(post);
      });
    }

    // コメントを追加（フォルダ絞り込み時はコメントを含めない）
    if (folderFilter === null && commentsResult.length > 0) {
      const columns = commentsResult[0].columns;
      commentsResult[0].values.forEach(row => {
        const comment: any = {};
        columns.forEach((col, idx) => {
          comment[col] = row[idx];
        });
        // カウントがnullの場合は0にする
        comment.likes_count = comment.likes_count || 0;
        comment.retweets_count = comment.retweets_count || 0;
        comment.views_count = comment.views_count || 0;
        items.push(comment);
      });
    }

    // ブックマーク日時でソート
    items.sort((a, b) => parseDbDate(b.bookmarked_at).getTime() - parseDbDate(a.bookmarked_at).getTime());

    // 閲覧権限のない投稿・コメントを除外する（非表示項目がページ枠を消費しないよう、ページング前に適用）
    const blockedUserIds = new Set(await getBlockRelatedUserIds(userIdNum));
    const visibleItems: any[] = [];
    for (const item of items) {
      const ownerId = Number(item.user_id);
      if (!Number.isSafeInteger(ownerId) || blockedUserIds.has(ownerId)) continue;

      if (item.type === 'post') {
        const visibility = await getPostVisibilityForViewer(userIdNum, Number(item.id));
        if (!visibility.visible) continue;
      } else {
        const parentPostId = Number(item.parent_post_id);
        if (!Number.isSafeInteger(parentPostId) || parentPostId <= 0) continue;
        const parentVisibility = await getPostVisibilityForViewer(userIdNum, parentPostId);
        if (!parentVisibility.visible) continue;
      }
      visibleItems.push(item);
    }

    // ページング（投稿とコメントを結合ソートした後に切り出す）
    const startIndex = (pageNum - 1) * limitNum;
    const pagedItems = visibleItems.slice(startIndex, startIndex + limitNum);

    // いいね状態を取得（投稿）
    const postIds = pagedItems.filter(i => i.type === 'post').map(i => i.id);
    const likedPostIds = new Set<number>();
    const retweetedPostIds = new Set<number>();
    
    if (postIds.length > 0) {
      const placeholders = postIds.map(() => '?').join(',');
      const likesResult = db.exec(
        `SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      if (likesResult.length > 0) {
        likesResult[0].values.forEach(v => likedPostIds.add(v[0] as number));
      }
      
      const retweetsResult = db.exec(
        `SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      if (retweetsResult.length > 0) {
        retweetsResult[0].values.forEach(v => retweetedPostIds.add(v[0] as number));
      }
    }

    // いいね状態を取得（コメント）
    const commentIds = pagedItems.filter(i => i.type === 'comment').map(i => i.id);
    const likedCommentIds = new Set<number>();
    const retweetedCommentIds = new Set<number>();
    
    if (commentIds.length > 0) {
      const placeholders = commentIds.map(() => '?').join(',');
      const likesResult = db.exec(
        `SELECT comment_id FROM comment_likes WHERE user_id = ? AND comment_id IN (${placeholders})`,
        [userIdNum, ...commentIds]
      );
      if (likesResult.length > 0) {
        likesResult[0].values.forEach(v => likedCommentIds.add(v[0] as number));
      }
      
      const retweetsResult = db.exec(
        `SELECT comment_id FROM comment_retweets WHERE user_id = ? AND comment_id IN (${placeholders})`,
        [userIdNum, ...commentIds]
      );
      if (retweetsResult.length > 0) {
        retweetsResult[0].values.forEach(v => retweetedCommentIds.add(v[0] as number));
      }
    }

    const itemsWithStatus = pagedItems.map(item => ({
      ...item,
      isLiked: item.type === 'post' ? likedPostIds.has(item.id) : likedCommentIds.has(item.id),
      isBookmarked: true,
      isRetweeted: item.type === 'post' ? retweetedPostIds.has(item.id) : retweetedCommentIds.has(item.id),
    }));

    return NextResponse.json(itemsWithStatus);
  } catch (error) {
    console.error('Get bookmarks error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
