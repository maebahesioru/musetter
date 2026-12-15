import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getViewerId } from '@/lib/privacy';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    
    // usernameパラメータは必須
    if (!username) {
      return NextResponse.json({ error: 'Username parameter is required' }, { status: 400 });
    }
    
    // ユーザー名で検索（大文字小文字を区別しない）
    const db = await getDb();
    // birth_date は非公開情報のため、本人が自分のプロフィールを取得したときだけ返す。
    // （編集モーダルが毎回空欄に戻る不具合の修正）
    const viewerId = await getViewerId(request);
    const result = db.exec(
      `SELECT id, username, display_name, avatar_url, header_url, bio, location, website, is_verified, is_private, created_at,
              badge_label, risk_label,
              CASE WHEN EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.type IN ('name_color_gold','premium') AND datetime(s.expires_at) > datetime('now')) THEN 'gold' ELSE NULL END AS name_color,
              CASE WHEN EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.type IN ('avatar_frame_rainbow','premium') AND datetime(s.expires_at) > datetime('now')) THEN 'rainbow' ELSE NULL END AS avatar_frame,
              CASE WHEN id = ? THEN birth_date ELSE NULL END AS birth_date
       FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1`,
      [viewerId ?? -1, username]
    );
    
    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    
    const columns = result[0].columns;
    const row = result[0].values[0];
    const user: Record<string, unknown> = {};
    columns.forEach((col, idx) => { user[col] = row[idx]; });

    // 受け取ったギフト（ショップ）の集計
    try {
      const gifts = db.exec(
        "SELECT item_id, COUNT(*) FROM shop_gifts WHERE receiver_id = ? GROUP BY item_id",
        [Number(user.id)]
      );
      user.gifts = gifts.length ? gifts[0].values.map((r) => ({ item_id: r[0], count: r[1] })) : [];
    } catch { user.gifts = []; }

    return NextResponse.json(user);
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
  }
}
