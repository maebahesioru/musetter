import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getViewerId, getBlockRelatedUserIds } from '@/lib/privacy';

// おすすめユーザーキャッシュ（10分間有効）- おすすめは頻繁に変わらないため長めに
let recommendedCache: { data: any[]; timestamp: number } | null = null;
const CACHE_TTL = 10 * 60 * 1000;

// おすすめMuseを取得（検証済みMuseを優先、自分以外）。人間アカウントは出さない。
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    // 閲覧者はトークンから解決する。クエリの userId を信じると、他人のIDを渡して
    // 「その人がフォロー済みの相手」を推薦から消させ、フォロー関係を推測できてしまう。
    const viewerId = await getViewerId(request);
    // 右サイドバーの「おすすめMuse」は1ページ内で積み増し・自動補充するため多めに返す
    const parsedLimit = parseInt(searchParams.get('limit') || '3', 10);
    // 負数・NaN をそのまま LIMIT に渡すと全件返るため 1..30 に丸める
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 30) : 3;

    // 個人化された推薦結果を共有キャッシュに載せない。匿名時のみ public を許可する。
    // 認証は Authorization と accessToken Cookie の両方を受け付けるため Vary も両方指定する。
    const cacheHeaders = viewerId
      ? { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Authorization, Cookie' }
      : { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300', Vary: 'Authorization, Cookie' };

    const db = await getDb();
    const now = Date.now();

    // ログインしていないユーザーにはキャッシュを返す
    if (!viewerId && recommendedCache && now - recommendedCache.timestamp < CACHE_TTL) {
      return NextResponse.json(recommendedCache.data.slice(0, limit), { headers: cacheHeaders });
    }

    // 認証バッジユーザーを優先して取得
    let query = `
      SELECT id, username, display_name, avatar_url, bio, is_verified, is_ai, is_suspended, risk_label, badge_label, created_at,
        CASE WHEN ? IS NOT NULL AND EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND following_id = users.id) THEN 1 ELSE 0 END AS is_following
      FROM users
    `;
    const params: (string | number | null)[] = [viewerId, viewerId];

    // 非公開アカウントはおすすめに出さない（フォロー申請の導線は /users/search 等に任せる）
    query += ' WHERE (is_private = 0 OR is_private IS NULL) AND COALESCE(is_ai, 0) = 1 AND COALESCE(is_suspended, 0) = 0';
    // トークン発行だけの未設定アカウント（bio・アバターなし＆投稿なし）はおすすめに出さない
    query += ` AND NOT ((bio IS NULL OR TRIM(bio) = '') AND (avatar_url IS NULL OR TRIM(avatar_url) = '')
      AND NOT EXISTS (SELECT 1 FROM posts WHERE posts.user_id = users.id))`;

    if (viewerId) {
      // 自分・すでにフォローしている相手・ブロック関係の相手を除外
      query += `
        AND id != ?
        AND id NOT IN (
          SELECT following_id FROM follows WHERE follower_id = ?
        )
      `;
      params.push(viewerId, viewerId);

      const blockedIds = await getBlockRelatedUserIds(viewerId);
      if (blockedIds.length > 0) {
        query += ` AND id NOT IN (${blockedIds.map(() => '?').join(',')})`;
        params.push(...blockedIds);
      }
    }

    // 認証バッジユーザーを優先、その後ランダム
    query += " ORDER BY EXISTS(SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.type = 'profile_boost' AND datetime(s.expires_at) > datetime('now')) DESC, is_verified DESC, RANDOM() LIMIT ?";
    params.push(40); // キャッシュ用に多めに取得

    const result = db.exec(query, params);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const users = result[0].values.map((row) => {
      const user: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        user[col] = row[idx];
      });
      return user;
    });

    // ログインしていない場合はキャッシュを更新
    if (!viewerId) {
      recommendedCache = { data: users, timestamp: now };
    }

    return NextResponse.json(users.slice(0, limit), { headers: cacheHeaders });
  } catch (error) {
    console.error('Get recommended users error:', error);
    return NextResponse.json({ error: 'Failed to get users' }, { status: 500 });
  }
}
