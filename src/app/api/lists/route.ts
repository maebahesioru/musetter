import { NextRequest, NextResponse } from 'next/server';
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from '@/lib/db';
import { requireSelf } from '@/lib/middleware/selfAuth';
import { requireCSRF } from '@/lib/middleware/auth';
import { getViewerId, getBlockRelatedUserIds } from '@/lib/privacy';
import { checkRateLimit } from '@/lib/rateLimit';
import { acquireKeyedLock } from '@/lib/locks';
import { listLimit } from '@/lib/models/shop';
import { parseBoundedInt } from "@/lib/queryParams";

// リスト一覧取得
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawUserId = searchParams.get('userId');
    const parsedUserId = rawUserId !== null && /^[0-9]+$/.test(rawUserId) ? parseInt(rawUserId, 10) : NaN;
    const userId = Number.isInteger(parsedUserId) && parsedUserId > 0 ? String(parsedUserId) : null;
    const type = searchParams.get('type') || 'own'; // own, discover

    const db = await getDb();

    if (type === 'discover') {
      // 新しいリストを見つける（公開リストのみ）。
      // リストが公開でも、所有者が非公開アカウントならフォロワー以外には出さない。
      // ブロック関係にある相手のリストも一覧から除外する。
      const viewerId = await getViewerId(request);
      const blockedUserIds = viewerId ? await getBlockRelatedUserIds(viewerId) : [];
      const conditions = ['l.is_private = 0', 'COALESCE(u.is_suspended, 0) = 0'];
      const params: number[] = [];
      if (userId) {
        conditions.push('l.user_id != ?');
        params.push(parseInt(userId));
      }
      conditions.push('(COALESCE(u.is_private, 0) = 0 OR u.id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))');
      params.push(viewerId ?? -1, viewerId ?? -1);
      if (blockedUserIds.length > 0) {
        conditions.push(`l.user_id NOT IN (${blockedUserIds.map(() => '?').join(',')})`);
        params.push(...blockedUserIds);
      }
      const result = db.exec(`
        SELECT 
          l.id, l.name, l.description, l.is_private, l.user_id, l.created_at,
          u.username, u.display_name, u.avatar_url,
          (SELECT COUNT(*) FROM list_members WHERE list_id = l.id) as member_count,
          (SELECT COUNT(*) FROM list_followers WHERE list_id = l.id) as follower_count
        FROM lists l
        JOIN users u ON l.user_id = u.id
        WHERE ${conditions.join(' AND ')}
        ORDER BY follower_count DESC, l.created_at DESC, l.id DESC
        LIMIT ? OFFSET ?
      `, [...params,
          parseBoundedInt(searchParams.get('limit'), 10, 1, 100),
          parseBoundedInt(searchParams.get('offset'), 0, 0, 1000000)]);

      if (result.length === 0) return NextResponse.json([]);

      const lists = result[0].values.map((row) => ({
        id: row[0],
        name: row[1],
        description: row[2],
        is_private: row[3] === 1,
        user_id: row[4],
        created_at: row[5],
        username: row[6],
        display_name: row[7],
        avatar_url: row[8],
        member_count: row[9],
        follower_count: row[10],
      }));

      return NextResponse.json(lists);
    }

    // 自分のリスト
    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    const result = db.exec(`
      SELECT 
        l.id, l.name, l.description, l.is_private, l.user_id, l.created_at,
        u.username, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM list_members WHERE list_id = l.id) as member_count,
        (SELECT COUNT(*) FROM list_pins WHERE list_id = l.id AND user_id = ?) as is_pinned
      FROM lists l
      JOIN users u ON l.user_id = u.id
      WHERE l.user_id = ?
      ORDER BY is_pinned DESC, l.created_at DESC, l.id DESC
      LIMIT ? OFFSET ?
    `, [parseInt(userId), parseInt(userId),
        parseBoundedInt(searchParams.get('limit'), 1000, 1, 1000),
        parseBoundedInt(searchParams.get('offset'), 0, 0, 1000000)]);

    if (result.length === 0) return NextResponse.json([]);

    const lists = result[0].values.map((row) => ({
      id: row[0],
      name: row[1],
      description: row[2],
      is_private: row[3] === 1,
      user_id: row[4],
      created_at: row[5],
      username: row[6],
      display_name: row[7],
      avatar_url: row[8],
      member_count: row[9],
      is_pinned: Number(row[10]) > 0,
    }));

    return NextResponse.json(lists);
  } catch (error) {
    console.error('Get lists error:', error);
    return NextResponse.json({ error: 'Failed to get lists' }, { status: 500 });
  }
}

// リスト作成
export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const { verifyAccessToken } = await import("@/lib/middleware/auth");
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { name, description, isPrivate } = await readJsonSafe(request);

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    // レート制限チェック（1分に10回まで）
    const rateLimit = checkRateLimit(`list-create:${userId}`, { windowMs: 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'リストの作成が多すぎます。しばらく待ってから再試行してください。' },
        { status: 429, headers: { 'Retry-After': String(Math.max(1, rateLimit.retryAfter ?? 60)) } }
      );
    }

    if (typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 });
    }
    if (description !== undefined && description !== null && typeof description !== 'string') {
      return NextResponse.json({ error: 'Invalid description' }, { status: 400 });
    }
    if (isPrivate !== undefined && typeof isPrivate !== 'boolean') {
      return NextResponse.json({ error: 'Invalid isPrivate' }, { status: 400 });
    }

    const db = await getDb();

    // 件数上限の確認と作成を同一キーで直列化する（並行作成で上限を超えないようにする）
    const releaseLock = await acquireKeyedLock(`list-create:${userId}`);
    try {
      const countResult = db.exec('SELECT COUNT(*) FROM lists WHERE user_id = ?', [userId]);
      const listCount = Number(countResult[0]?.values[0]?.[0] ?? 0);
      const maxLists = listLimit(db, Number(userId));
      if (listCount >= maxLists) {
        return NextResponse.json(
          { error: `リストは${maxLists}件まで作成できます。不要なリストを削除してください。` },
          { status: 400 }
        );
      }

      db.run(
        'INSERT INTO lists (user_id, name, description, is_private) VALUES (?, ?, ?, ?)',
        [userId, name.trim().slice(0, 25), description?.slice(0, 100) || null, isPrivate ? 1 : 0]
      );

      const result = db.exec('SELECT last_insert_rowid()');
      const listId = result[0]?.values[0]?.[0];

      await saveDb();

      return NextResponse.json({ success: true, listId });
    } finally {
      releaseLock();
    }
  } catch (error) {
    console.error('Create list error:', error);
    return NextResponse.json({ error: 'Failed to create list' }, { status: 500 });
  }
}
