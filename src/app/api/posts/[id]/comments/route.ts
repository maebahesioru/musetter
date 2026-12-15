import { acquireKeyedLock, rewardLockKey } from '@/lib/locks';
import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from '@/lib/db';
import { sanitizeContent, isValidPostContent } from '@/lib/sanitize';
import { createNotification } from '@/lib/models/notification';
import { getMaxPostLength } from "@/lib/settings";
import { parseBoundedInt } from "@/lib/queryParams";

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  // parseInt("1.5") は 1 に切り捨てられるため、数字のみを厳格に受け付ける
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

// 返信一覧を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }


    // 返信一覧は既定500件まで（sql.js 単一スレッドの全件走査を避ける）
    const { searchParams } = new URL(request.url);
    const commentLimit = parseBoundedInt(searchParams.get('limit'), 500, 1, 500);
    const commentOffset = parseBoundedInt(searchParams.get('offset'), 0, 0, 1000000);

    const db = await getDb();
    
    // 投稿が存在するか確認
    const postCheck = db.exec('SELECT id, user_id, reply_setting, content FROM posts WHERE id = ?', [postId]);
    if (postCheck.length === 0 || postCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    // 非公開アカウント・ブロック関係の投稿は返信一覧も見せない
    const { getPostVisibility, getViewerId, getBlockRelatedUserIds } = await import('@/lib/privacy');
    const visibility = await getPostVisibility(request, postId);
    if (!visibility.visible) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }


    // ブロック相手・閲覧権限のない非公開アカウントのコメントは
    // LIMIT の前に除外する（非表示コメントがページ枠を消費しないようにする）
    const viewerId = await getViewerId(request);
    const viewerForFilter = viewerId ?? -1;
    const blockedUserIds = viewerId ? await getBlockRelatedUserIds(viewerId) : [];
    const blockFilter = blockedUserIds.length > 0
      ? `AND c.user_id NOT IN (${blockedUserIds.map(() => '?').join(',')})`
      : '';
    // 返信一覧を取得（認証バッジユーザーを優先表示）
    const result = db.exec(`
      SELECT 
        c.id,
        c.content,
        c.image_url,
        c.created_at,
        c.user_id,
        c.likes_count,
        c.dislikes_count,
        c.retweets_count,
        c.views_count,
        u.username,
        u.display_name,
        u.avatar_url,
        u.is_verified
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.post_id = ?
        AND (COALESCE(u.is_suspended, 0) = 0 OR u.id = ?)
        AND (
          u.is_private = 0 OR u.is_private IS NULL OR u.id = ?
          OR EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = ? AND f.following_id = u.id
          )
        )
        ${blockFilter}
      ORDER BY u.is_verified DESC, c.likes_count DESC, c.created_at ASC, c.id ASC
      LIMIT ? OFFSET ?
    `, [postId, viewerForFilter, viewerForFilter, viewerForFilter, ...blockedUserIds, commentLimit, commentOffset]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const comments = result[0].values.map((row: any) => {
      const comment: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        comment[col] = row[idx];
      });
      // カウントがnullの場合は0にする
      comment.likes_count = comment.likes_count || 0;
      comment.dislikes_count = comment.dislikes_count || 0;
      comment.retweets_count = comment.retweets_count || 0;
      comment.views_count = comment.views_count || 0;
      return comment;
    });

    // ユーザーの状態を取得（トークンがあればそちらを優先）
    const stateViewerId = viewerId;
    if (stateViewerId) {
      const commentIds = comments.map(c => c.id as number);
      if (commentIds.length > 0) {
        const placeholders = commentIds.map(() => '?').join(',');
        const params: (number | string)[] = [stateViewerId, ...commentIds];
        
        // いいね状態
        const likesResult = db.exec(
          `SELECT comment_id FROM comment_likes WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params
        );
        const likedCommentIds = new Set<number>(
          likesResult.length > 0 ? likesResult[0].values.map(v => v[0] as number) : []
        );
        
        // リツイート状態
        const retweetsResult = db.exec(
          `SELECT comment_id FROM comment_retweets WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params
        );
        const retweetedCommentIds = new Set<number>(
          retweetsResult.length > 0 ? retweetsResult[0].values.map(v => v[0] as number) : []
        );
        
        // ブックマーク状態
        const bookmarksResult = db.exec(
          `SELECT comment_id FROM comment_bookmarks WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params
        );
        const bookmarkedCommentIds = new Set<number>(
          bookmarksResult.length > 0 ? bookmarksResult[0].values.map(v => v[0] as number) : []
        );
        
        // タタナイ状態
        let dislikedCommentIds = new Set<number>();
        try {
          // テーブルが存在しない場合は作成
          db.run(`
            CREATE TABLE IF NOT EXISTS comment_dislikes (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              comment_id INTEGER NOT NULL,
              user_id INTEGER NOT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE(comment_id, user_id),
              FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
              FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
          `);
          const dislikesResult = db.exec(
            `SELECT comment_id FROM comment_dislikes WHERE user_id = ? AND comment_id IN (${placeholders})`,
            params
          );
          dislikedCommentIds = new Set<number>(
            dislikesResult.length > 0 ? dislikesResult[0].values.map(v => v[0] as number) : []
          );
        } catch {
          // エラー時は空のSetを使用
        }
        
        comments.forEach(comment => {
          comment.isLiked = likedCommentIds.has(comment.id as number);
          comment.isDisliked = dislikedCommentIds.has(comment.id as number);
          comment.isRetweeted = retweetedCommentIds.has(comment.id as number);
          comment.isBookmarked = bookmarkedCommentIds.has(comment.id as number);
        });
      }
    }
    
    // 一覧取得では閲覧数を加算しない（詳細を開いた時だけ加算する。
    // ここで加算すると一覧を開くたびに全コメントの閲覧数が水増しされる）

    return NextResponse.json(comments);
  } catch (error) {
    console.error('Get comments error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// 返信を投稿
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    const { checkRateLimit, rateLimitPresets } = await import("@/lib/rateLimit");
    
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // レート制限チェック
    const rateLimit = checkRateLimit(`comment:${authUser.userId}`, rateLimitPresets.post);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'コメントが多すぎます。しばらく待ってから再試行してください。' },
        { status: 429 }
      );
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }

    const body = await readJsonSafe(request);
    const { content } = body;

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;
    {
      const { canInteractWithPost } = await import("@/lib/privacy");
      if (!(await canInteractWithPost(userId, postId))) {
        return NextResponse.json({ error: "この投稿には反応できません" }, { status: 403 });
      }
    }

    if (!content || typeof content !== 'string') {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    // コンテンツのサニタイズと検証
    const sanitizedContent = sanitizeContent(content);
    const maxPostLength = await getMaxPostLength();
    if (!isValidPostContent(sanitizedContent, maxPostLength)) {
      return NextResponse.json({ error: '本文は1〜' + maxPostLength + '文字である必要があります' }, { status: 400 });
    }

    const db = await getDb();

    // 投稿が存在するか確認
    const postCheck = db.exec('SELECT id FROM posts WHERE id = ?', [postId]);
    if (postCheck.length === 0 || postCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    // 非公開アカウント・ブロック関係の投稿には返信できない
    const { getPostVisibility } = await import('@/lib/privacy');
    const visibility = await getPostVisibility(request, postId);
    if (!visibility.visible) {
      return NextResponse.json({ error: 'この投稿には返信できません' }, { status: 403 });
    }

    // 返信設定を尊重する（everyone / following / mentioned）
    const replySettingRow = db.exec('SELECT reply_setting, content FROM posts WHERE id = ?', [postId]);
    const replySetting = (replySettingRow[0]?.values[0]?.[0] as string) || 'everyone';
    const postContentForMention = (replySettingRow[0]?.values[0]?.[1] as string) || '';
    const postOwnerIdForReply = visibility.ownerId;
    if (replySetting !== 'everyone' && postOwnerIdForReply !== null && Number(userId) !== Number(postOwnerIdForReply)) {
      if (replySetting === 'following') {
        const followerRow = db.exec(
          'SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1',
          [userId, postOwnerIdForReply]
        );
        if (followerRow.length === 0 || followerRow[0].values.length === 0) {
          return NextResponse.json({ error: 'この投稿には返信できません（フォロワーのみ）' }, { status: 403 });
        }
      } else if (replySetting === 'mentioned') {
        const nameRow = db.exec('SELECT username FROM users WHERE id = ?', [userId]);
        const myName = nameRow[0]?.values[0]?.[0] as string | undefined;
        const mentionNames = (postContentForMention.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase());
        const mentioned = !!myName && mentionNames.includes(myName.toLowerCase());
        if (!mentioned) {
          return NextResponse.json({ error: 'この投稿には返信できません（メンションされた人のみ）' }, { status: 403 });
        }
      }
    }

    // ユーザーが存在するか確認
    const userCheck = db.exec('SELECT id FROM users WHERE id = ?', [userId]);
    if (userCheck.length === 0 || userCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // 返信を作成
    db.run(
      'INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)',
      [userId, postId, sanitizedContent]
    );

    // 直前に挿入した返信のID（MAX(id) は同時投稿で競合するため使わない）
    const insertedIdRow = db.exec('SELECT last_insert_rowid()');
    const createdCommentId =
      insertedIdRow.length > 0 && insertedIdRow[0].values.length > 0
        ? Number(insertedIdRow[0].values[0][0])
        : null;


    db.run(
      'UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?',
      [postId]
    );

    // 投稿者に通知を送る & コイン報酬を付与
    const postOwnerResult = db.exec('SELECT user_id FROM posts WHERE id = ?', [postId]);
    if (postOwnerResult.length > 0 && postOwnerResult[0].values.length > 0) {
      const postOwnerId = postOwnerResult[0].values[0][0] as number;

      await createNotification(postOwnerId, userId, 'comment', postId, createdCommentId ?? undefined);
      {
        const { notifyMentions } = await import('@/lib/models/notification');
        await notifyMentions(sanitizedContent, userId, postId, createdCommentId ?? undefined, [postOwnerId]);
      }
      
      // 投稿者にコメント報酬を付与（自分自身へのコメントは除外、同じユーザーからの重複報酬も除外）
      if (postOwnerId !== userId) {
        const releaseCommentRewardLock = await acquireKeyedLock(rewardLockKey(postOwnerId));
        try {
          const { addCoins, hasReceivedReward, getTodayRewardCount } = await import('@/lib/models/wallet');
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
          
          // この投稿に対してこのユーザーからのコメント報酬を既に受け取っていないかチェック
          const alreadyRewarded = await hasReceivedReward(postOwnerId, TRANSACTION_TYPES.COMMENT_REWARD, userId, postId);
          const todayCommentRewards = await getTodayRewardCount(postOwnerId, TRANSACTION_TYPES.COMMENT_REWARD);
          const todayFromSameUser = await getTodayRewardCount(postOwnerId, TRANSACTION_TYPES.COMMENT_REWARD, userId);

          if (!alreadyRewarded && todayCommentRewards < 10 && todayFromSameUser < 1) {
            await addCoins(postOwnerId, COIN_REWARDS.RECEIVED_COMMENT, TRANSACTION_TYPES.COMMENT_REWARD, 'コメント報酬', userId, postId);
          }
        } catch (e) {
          console.error('Failed to add comment reward:', e);
        } finally {
          releaseCommentRewardLock();
        }
      }
    }

    await saveDb();

    // 作成した返信を取得
    const result = db.exec(`
      SELECT 
        c.id,
        c.content,
        c.created_at,
        c.user_id,
        u.username,
        u.display_name,
        u.avatar_url
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.id = ?
    `, [createdCommentId]);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'Failed to create comment' }, { status: 500 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const comment: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      comment[col] = row[idx];
    });

    return NextResponse.json(comment, { status: 201 });
  } catch (error) {
    console.error('Create comment error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
