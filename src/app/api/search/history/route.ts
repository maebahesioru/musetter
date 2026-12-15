import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDbSoon } from '@/lib/db';
import { verifyAccessToken, requireCSRF } from '@/lib/middleware/auth';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { checkRateLimit } from '@/lib/rateLimit';
import { searchHistoryLimit } from '@/lib/models/shop';
import { parseBoundedInt } from "@/lib/queryParams";

const MAX_SEARCH_HISTORY_QUERY_LENGTH = 500;

// 検索履歴取得
export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const db = await getDb();
    const sp = new URL(request.url).searchParams;
    const result = db.exec(`
      SELECT DISTINCT query, MAX(created_at) as created_at
      FROM search_history
      WHERE user_id = ?
      GROUP BY query
      ORDER BY created_at DESC, query ASC
      LIMIT ? OFFSET ?
    `, [userId,
        parseBoundedInt(sp.get("limit"), 10, 1, 100),
        parseBoundedInt(sp.get("offset"), 0, 0, 1000000)]);

    if (result.length === 0) return NextResponse.json([]);

    const history = result[0].values.map(row => ({
      query: row[0],
      created_at: row[1],
    }));

    return NextResponse.json(history);
  } catch (error) {
    console.error('Get search history error:', error);
    return NextResponse.json({ error: 'Failed to get history' }, { status: 500 });
  }
}

// 検索履歴追加
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { query } = await readJsonSafe(request);

    if (typeof query !== 'string' || !query.trim()) {
      return NextResponse.json({ error: 'query is required' }, { status: 400 });
    }

    const trimmedQuery = query.trim();
    if (trimmedQuery.length > MAX_SEARCH_HISTORY_QUERY_LENGTH) {
      return NextResponse.json(
        { error: `検索語は${MAX_SEARCH_HISTORY_QUERY_LENGTH}文字以内で指定してください` },
        { status: 400 }
      );
    }

    const rateLimit = checkRateLimit(`search-history:${authUser.userId}`, {
      windowMs: 60 * 1000,
      maxRequests: 30,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: '検索履歴の保存が多すぎます。しばらく待ってから再試行してください。' },
        { status: 429 }
      );
    }

    const db = await getDb();
    db.run(
      'INSERT INTO search_history (user_id, query) VALUES (?, ?)',
      [authUser.userId, trimmedQuery]
    );
    db.run(
      `DELETE FROM search_history
       WHERE user_id = ?
         AND id NOT IN (
           SELECT id FROM search_history
           WHERE user_id = ?
           ORDER BY id DESC
           LIMIT ${searchHistoryLimit(db, Number(authUser.userId))}
         )`,
      [authUser.userId, authUser.userId]
    );
    void saveDbSoon();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Add search history error:', error);
    return NextResponse.json({ error: 'Failed to add history' }, { status: 500 });
  }
}

// 検索履歴削除
export async function DELETE(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { query } = await readJsonSafe(request);

    if (query !== undefined && query !== null && typeof query !== 'string') {
      return NextResponse.json({ error: 'query must be a string' }, { status: 400 });
    }

    const db = await getDb();

    if (typeof query === 'string' && query) {
      // 特定のクエリを削除
      db.run(
        'DELETE FROM search_history WHERE user_id = ? AND query = ?',
        [authUser.userId, query]
      );
    } else {
      // 全履歴を削除
      db.run('DELETE FROM search_history WHERE user_id = ?', [authUser.userId]);
    }

    void saveDbSoon();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete search history error:', error);
    return NextResponse.json({ error: 'Failed to delete history' }, { status: 500 });
  }
}
