import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";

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

    // 対象が存在しない場合は404（孤児行の作成を防ぐ）
    {
      const { getDb: getDbGuard } = await import("@/lib/db");
      const dbGuard = await getDbGuard();
      const guardResult = dbGuard.exec("SELECT 1 FROM comments WHERE id = ? LIMIT 1", [commentId]);
      if (guardResult.length === 0 || guardResult[0].values.length === 0) {
        return NextResponse.json({ error: "Comment not found" }, { status: 404 });
      }
    }
    // 状態はクエリ userId ではなくトークン/Cookie 由来の閲覧者で判定する
    const { getViewerId } = await import('@/lib/privacy');
    const userId = await getViewerId(request);
    if (!userId) {
      return NextResponse.json({ bookmarked: false });
    }

    const db = await getDb();
    const result = db.exec(
      'SELECT id FROM comment_bookmarks WHERE comment_id = ? AND user_id = ?',
      [commentId, userId]
    );

    return NextResponse.json({ bookmarked: result.length > 0 && result[0].values.length > 0 });
  } catch (error) {
    console.error('Get comment bookmark error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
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
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // ブロック・非公開アカウントの相手には反応させない
    {
      const { canInteractWithComment } = await import("@/lib/privacy");
      if (!(await canInteractWithComment(authUser.userId, commentId))) {
        return NextResponse.json({ error: "このコメントには反応できません" }, { status: 403 });
      }
    }

    const userId = authUser.userId;

    const db = await getDb();

    const existing = db.exec(
      'SELECT id FROM comment_bookmarks WHERE comment_id = ? AND user_id = ?',
      [commentId, userId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ success: true, bookmarked: true, already: true });
    }

    // 対象コメントが存在しない場合は404（孤児行の作成を防ぐ）
    {
      const chk = db.exec('SELECT 1 FROM comments WHERE id = ? LIMIT 1', [commentId]);
      if (chk.length === 0 || chk[0].values.length === 0) {
        return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
      }
    }

    db.run(
      'INSERT INTO comment_bookmarks (comment_id, user_id) VALUES (?, ?)',
      [commentId, userId]
    );

    await saveDb();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Bookmark comment error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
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
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // ブロック・非公開アカウントの相手には反応させない
    {
      const { canInteractWithComment } = await import("@/lib/privacy");
      if (!(await canInteractWithComment(authUser.userId, commentId))) {
        return NextResponse.json({ error: "このコメントには反応できません" }, { status: 403 });
      }
    }

    const userId = authUser.userId;

    const db = await getDb();

    db.run(
      'DELETE FROM comment_bookmarks WHERE comment_id = ? AND user_id = ?',
      [commentId, userId]
    );

    await saveDb();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Unbookmark comment error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
