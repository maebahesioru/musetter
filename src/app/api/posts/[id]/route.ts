import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb, saveDbSoon } from '@/lib/db';
import { getPollByPostId } from '@/lib/models/poll';
import { getQuotedPostsByIds } from '@/lib/models/post';
import { verifyAccessToken, getClientIp } from "@/lib/middleware/auth";
import { isDuplicatePostView, postViewKey } from '@/lib/viewDedupe';
import { getViewerId, isBlockedBetween, canViewUserContent } from "@/lib/privacy";
import { purgePostChildren } from "@/lib/dbCleanup";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";
import { getMaxPostLength } from "@/lib/settings";
import { parseDbDate } from "@/lib/utils/date";
import { sanitizeContent } from "@/lib/sanitize";

// 閲覧数は高頻度なので saveDbSoon でまとめて永続化する。
// 重複排除は src/lib/viewDedupe.ts の共有インスタンスで行う
// （フィード印象 POST と窓を共有しないと同一閲覧者が二重に数えられるため）。
let pendingViewSaves = 0;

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
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }

    // 投票の「自分の選択」はクエリ userId ではなく、トークン/Cookie 由来の閲覧者で判定する

    const db = await getDb();
    const result = db.exec(`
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
        p.is_published,
        u.id as user_id,
        u.username,
        u.display_name,
        u.avatar_url,
        u.is_verified
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.id = ?
    `, [postId]);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const post: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      post[col] = row[idx];
    });

    // ブロック関係・非公開アカウントの投稿は見せない
    const viewerIdForPost = await getViewerId(request);
    if (await isBlockedBetween(viewerIdForPost, post.user_id as number)) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }
    // 予約投稿（is_published = 0）は公開前は投稿者本人にしか見せない
    if (Number(post.is_published) === 0 && viewerIdForPost !== Number(post.user_id)) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }
    if (!(await canViewUserContent(viewerIdForPost, post.user_id as number))) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    // ブックマーク数を取得
    const bookmarkCountResult = db.exec(
      'SELECT COUNT(*) as count FROM bookmarks WHERE post_id = ?',
      [postId]
    );
    const bookmarksCount = bookmarkCountResult.length > 0 ? bookmarkCountResult[0].values[0][0] : 0;
    post.bookmarks_count = bookmarksCount;

    // 投票データを取得
    const poll = await getPollByPostId(postId, viewerIdForPost ?? undefined);
    post.poll = poll;

    // 引用投稿データを取得
    if (post.quote_post_id) {
      const quotedPostsMap = await getQuotedPostsByIds([post.quote_post_id as number]);
      post.quoted_post = quotedPostsMap.get(post.quote_post_id as number) || null;
    }

    // 鍵アカ投稿の引用経由の漏洩を防ぐ
    {
      const { getViewerId, stripInvisibleQuotedPosts } = await import('@/lib/privacy');
      await stripInvisibleQuotedPosts(await getViewerId(request), [post]);
    }

    // 閲覧数を増やす（同一閲覧者の連続リロードは除外。自分の投稿は数えない）
    const isOwnPost = viewerIdForPost !== null && Number(post.user_id) === viewerIdForPost;
    if (!isOwnPost && !isDuplicatePostView(postViewKey(viewerIdForPost, getClientIp(request), postId))) {
      db.run('UPDATE posts SET views_count = views_count + 1 WHERE id = ?', [postId]);
      post.views_count = Number(post.views_count ?? 0) + 1;
      pendingViewSaves += 1;
      if (pendingViewSaves % 25 === 0) {
        void saveDbSoon();
      }
    }

    return NextResponse.json(post);
  } catch (error) {
    console.error('Get post error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// 投稿を編集
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }

    const { userId, content } = await readJsonSafe(request);
    
    // 認証済みユーザーと一致するか確認
    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    if (typeof content !== 'string' || !content.trim()) {
      return NextResponse.json({ error: 'content is required' }, { status: 400 });
    }

    const maxPostLength = await getMaxPostLength();
    if (content.length > maxPostLength) {
      return NextResponse.json({ error: '本文は' + maxPostLength + '文字以内で入力してください' }, { status: 400 });
    }

    const db = await getDb();

    // 投稿の所有者確認
    const post = db.exec(`SELECT user_id, created_at FROM posts WHERE id = ?`, [postId]);
    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    // values は number、body の userId は文字列になり得るため数値で比較する
    if (Number(post[0].values[0][0]) !== authUser.userId) {
      return NextResponse.json({ error: 'Not authorized' }, { status: 403 });
    }

    // 投稿から30分以内のみ編集可能
    // DB の created_at は UTC naive。new Date(str) だとローカル解釈で 9 時間ずれる
    const createdAt = parseDbDate(post[0].values[0][1] as string);
    const now = new Date();
    const diffMinutes = (now.getTime() - createdAt.getTime()) / (1000 * 60);
    
    if (diffMinutes > 30) {
      return NextResponse.json({ error: '投稿から30分以上経過しているため編集できません' }, { status: 400 });
    }

    // 現在の内容を履歴に保存
    const currentContent = db.exec('SELECT content FROM posts WHERE id = ?', [postId]);
    if (currentContent.length > 0 && currentContent[0].values.length > 0) {
      const oldContent = currentContent[0].values[0][0] as string;
      db.run(
        'INSERT INTO post_edit_history (post_id, content) VALUES (?, ?)',
        [postId, oldContent]
      );
    }

    // 投稿を更新
    db.run('UPDATE posts SET content = ? WHERE id = ?', [sanitizeContent(content).trim(), postId]);

    const { saveDb } = await import('@/lib/db');
    await saveDb();

    return NextResponse.json({ success: true, message: '投稿を更新しました' });
  } catch (error) {
    console.error('Update post error:', error);
    return NextResponse.json({ error: 'Failed to update post' }, { status: 500 });
  }
}

// 投稿を削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }

    // ボディは省略可。空ボディで request.json() が例外を投げて 500 になっていた。
    let bodyUserId: number | null = null;
    try {
      const body = await readJsonSafe(request);
      if (body && typeof body.userId === "number") bodyUserId = body.userId;
    } catch {
      bodyUserId = null;
    }
    if (bodyUserId !== null && bodyUserId !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    const userId = authUser.userId;

    const db = await getDb();

    // 投稿の所有者確認（パラメータ化クエリを使用）
    const post = db.exec('SELECT user_id, image_url FROM posts WHERE id = ?', [postId]);
    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    if (post[0].values[0][0] !== userId) {
      return NextResponse.json({ error: 'Not authorized' }, { status: 403 });
    }

    // 関連データを削除（sql.js は外部キーが無効なので明示的に消す）
    purgePostChildren(db, postId);

    // 投稿を削除
    db.run('DELETE FROM posts WHERE id = ?', [postId]);

    const { saveDb } = await import('@/lib/db');
    await saveDb();

    // 投稿に添付していた画像も、他から参照されていなければ実ファイルを消す
    await deleteUploadIfUnused(db, post[0].values[0][1] as string | null);

    // 削除した投稿がトレンドに残らないようキャッシュを破棄
    try {
      const { invalidateTrendsCache } = await import('@/lib/trendsCache');
      invalidateTrendsCache();
    } catch { /* キャッシュ破棄の失敗は致命的ではない */ }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete post error:', error);
    return NextResponse.json({ error: 'Failed to delete post' }, { status: 500 });
  }
}
