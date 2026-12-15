import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from '@/lib/db';
import { sanitizeContent, isValidPostContent } from '@/lib/sanitize';
import { getMaxPostLength } from "@/lib/settings";
import { parseBoundedInt } from "@/lib/queryParams";
import { createNotification } from '@/lib/models/notification';

function validateId(id: string): number | null {
  // parseInt("1.5") は 1 に切り捨てられるため、数字のみを厳格に受け付ける
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

// 返信への返信一覧を取得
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

    const { searchParams } = new URL(request.url);
    const replyLimit = parseBoundedInt(searchParams.get('limit'), 500, 1, 500);
    const replyOffset = parseBoundedInt(searchParams.get('offset'), 0, 0, 1000000);

    const db = await getDb();
    const rootComment = db.exec('SELECT post_id, user_id FROM comments WHERE id = ?', [commentId]);
    if (rootComment.length === 0 || rootComment[0].values.length === 0) {
      // 存在しないコメントは 200 [] ではなく 404 を返す
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }
    const { getPostVisibility, getViewerId, getBlockRelatedUserIds, canViewUserContent } = await import('@/lib/privacy');
    const viewerId = await getViewerId(request);
    const rootAuthorId = Number(rootComment[0].values[0][1]);
    if (!(await canViewUserContent(viewerId, rootAuthorId))) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }
    const rootVisibility = await getPostVisibility(request, Number(rootComment[0].values[0][0]));
    if (!rootVisibility.exists || !rootVisibility.visible) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    const viewerForFilter = viewerId ?? -1;
    const blockedUserIds = viewerId ? await getBlockRelatedUserIds(viewerId) : [];
    const blockFilter = blockedUserIds.length > 0
      ? `AND cr.user_id NOT IN (${blockedUserIds.map(() => '?').join(',')})`
      : '';

    const result = db.exec(`
      SELECT 
        cr.id,
        cr.content,
        cr.image_url,
        cr.created_at,
        cr.user_id,
        cr.likes_count,
        u.username,
        u.display_name,
        u.avatar_url
      FROM comment_replies cr
      JOIN users u ON cr.user_id = u.id
      WHERE cr.comment_id = ?
        AND (COALESCE(u.is_suspended, 0) = 0 OR u.id = ?)
        AND (
          u.is_private = 0 OR u.is_private IS NULL OR u.id = ?
          OR EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = ? AND f.following_id = u.id
          )
        )
        ${blockFilter}
      ORDER BY cr.created_at ASC, cr.id ASC
      LIMIT ? OFFSET ?
    `, [commentId, viewerForFilter, viewerForFilter, viewerForFilter, ...blockedUserIds, replyLimit, replyOffset]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const replies = result[0].values.map((row: any) => {
      const reply: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        reply[col] = row[idx];
      });
      reply.likes_count = reply.likes_count || 0;
      return reply;
    });

    return NextResponse.json(replies);
  } catch (error) {
    console.error('Get comment replies error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// 返信への返信を投稿
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    // 投稿者IDはボディではなくトークンから決める（他人の userId を騙れないように）
    const { verifyAccessToken, requireCSRF } = await import('@/lib/middleware/auth');
    const { checkRateLimit, rateLimitPresets } = await import('@/lib/rateLimit');
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    // 返信スパム対策: ユーザー単位で 10 回/分 に制限する
    const rateLimit = checkRateLimit(`comment-reply:${authUser.userId}`, rateLimitPresets.post);
    if (!rateLimit.allowed) {
      const retryAfter = rateLimit.retryAfter ?? Math.ceil((rateLimit.resetTime - Date.now()) / 1000);
      return NextResponse.json(
        { error: '返信の送信が多すぎます。しばらく待ってから再試行してください。' },
        { status: 429, headers: { 'Retry-After': String(Math.max(1, retryAfter)) } }
      );
    }

    const body = await readJsonSafe(request);
    const { content } = body;
    // ブロック・非公開アカウントの相手には返信させない
    {
      const { canInteractWithComment } = await import("@/lib/privacy");
      if (!(await canInteractWithComment(authUser.userId, commentId))) {
        return NextResponse.json({ error: "このコメントには反応できません" }, { status: 403 });
      }
    }
    const userId = authUser.userId;

    if (!content || typeof content !== 'string') {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    const sanitizedContent = sanitizeContent(content);
    const maxPostLength = await getMaxPostLength();
    if (!isValidPostContent(sanitizedContent, maxPostLength)) {
      return NextResponse.json({ error: '本文は1〜' + maxPostLength + '文字である必要があります' }, { status: 400 });
    }

    const db = await getDb();

    // コメントが存在するか確認（通知先の特定のため投稿主と投稿IDも取得する）
    const commentCheck = db.exec('SELECT id, user_id, post_id FROM comments WHERE id = ?', [commentId]);
    if (commentCheck.length === 0 || commentCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }
    const commentOwnerId = Number(commentCheck[0].values[0][1]);
    const parentPostId = Number(commentCheck[0].values[0][2]);

    // 返信を作成
    db.run(
      'INSERT INTO comment_replies (comment_id, user_id, content) VALUES (?, ?, ?)',
      [commentId, userId, sanitizedContent]
    );

    // saveDb() は database.export() を呼ぶため last_insert_rowid() が 0 に戻る。
    // INSERT 直後にIDを控えてから保存する。
    const insertedRow = db.exec('SELECT last_insert_rowid()');
    const insertedReplyId = insertedRow.length > 0 && insertedRow[0].values.length > 0
      ? Number(insertedRow[0].values[0][0])
      : 0;

    await saveDb();

    if (!insertedReplyId) {
      return NextResponse.json({ error: 'Failed to create reply' }, { status: 500 });
    }

    // 作成した返信を取得
    const result = db.exec(`
      SELECT 
        cr.id,
        cr.content,
        cr.created_at,
        cr.user_id,
        cr.likes_count,
        u.username,
        u.display_name,
        u.avatar_url
      FROM comment_replies cr
      JOIN users u ON cr.user_id = u.id
      WHERE cr.id = ?
    `, [insertedReplyId]);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'Failed to create reply' }, { status: 500 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const reply: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      reply[col] = row[idx];
    });

    // 返信されたことをコメント主に通知する（自分自身への通知は createNotification 側で除外）
    if (Number.isFinite(commentOwnerId) && commentOwnerId > 0) {
      await createNotification(commentOwnerId, userId, 'reply', parentPostId, commentId);
    }
    {
      const { notifyMentions } = await import('@/lib/models/notification');
      await notifyMentions(sanitizedContent, userId, parentPostId, commentId, [commentOwnerId]);
    }

    return NextResponse.json(reply, { status: 201 });
  } catch (error) {
    console.error('Create comment reply error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * 返信への返信を削除する。?replyId=N で対象を指定し、本人または管理者のみ許可。
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { verifyAccessToken, requireCSRF } = await import('@/lib/middleware/auth');
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const replyId = validateId(searchParams.get('replyId') || '');
    if (!replyId) {
      return NextResponse.json({ error: 'replyId is required' }, { status: 400 });
    }

    const db = await getDb();
    const found = db.exec('SELECT user_id, comment_id FROM comment_replies WHERE id = ?', [replyId]);
    if (found.length === 0 || found[0].values.length === 0) {
      return NextResponse.json({ error: 'Reply not found' }, { status: 404 });
    }
    if (Number(found[0].values[0][1]) !== commentId) {
      return NextResponse.json({ error: 'Reply does not belong to this comment' }, { status: 400 });
    }

    const ownerId = Number(found[0].values[0][0]);
    let isAdmin = false;
    if (ownerId !== authUser.userId) {
      const adminRow = db.exec('SELECT is_admin FROM users WHERE id = ?', [authUser.userId]);
      isAdmin = adminRow.length > 0 && adminRow[0].values.length > 0 && Number(adminRow[0].values[0][0]) === 1;
      if (!isAdmin) {
        return NextResponse.json({ error: 'この返信を削除する権限がありません' }, { status: 403 });
      }
    }

    db.run('DELETE FROM comment_replies WHERE id = ?', [replyId]);
    await saveDb();

    return NextResponse.json({ success: true, id: replyId, deletedByAdmin: isAdmin });
  } catch (error) {
    console.error('Delete comment reply error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
